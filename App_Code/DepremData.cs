using System;
using System.Collections.Generic;
using System.Configuration;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Text;
using System.Web;
using System.Web.Script.Serialization;

namespace DepremHarita
{
    public class DepremData : IHttpHandler
    {
        private const int DefaultLimit = 1000;
        private const string TimeFmt = "yyyy-MM-dd'T'HH:mm:ss.ffff";
        private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

        // web.config > appSettings: MaxRadiusKm ve MaxLimit (yoksa 1000 km / 20000 kayıt)
        private static readonly int MaxRadiusKm = ReadInt("MaxRadiusKm", 1000);
        private static readonly int MaxLimit = ReadInt("MaxLimit", 20000);

        private static int ReadInt(string key, int def)
        {
            int v;
            return int.TryParse(ConfigurationManager.AppSettings[key], NumberStyles.Integer, Inv, out v) && v > 0 ? v : def;
        }

        private static string LimitMsg()
        {
            return "Bu sitede en fazla " + MaxLimit + " deprem ve " + MaxRadiusKm + " km yarıçap kullanılabilir. " +
                   "Bu değerleri değiştirmek için uygulamayı indirip kendi sunucunuza yüklemeniz gerekir.";
        }

        private class ApiException : Exception
        {
            public int Status = 400;
            public ApiException(string message) : base(message) { }
            public ApiException(string message, int status) : base(message) { Status = status; }
        }

        private class Q
        {
            public double Lat, Lng, Radius;
            public DateTime Start, EndExclusive;
            public double? MinM, MaxM, MinD, MaxD;
            public int Limit;
        }

        // Önce sınır kutusu (bounding box, 180° boylam geçişi dahil), sonra Haversine (R = 6371 km).
        private const string Prefix = @"
SET NOCOUNT ON;
DECLARE @dLat float = @r / 111.19492664455873;
DECLARE @latMin float = @lat - @dLat, @latMax float = @lat + @dLat;
DECLARE @dLon float = CASE WHEN @latMax >= 90 OR @latMin <= -90 OR SIN(@r / 6371.0) >= COS(RADIANS(@lat)) THEN 180
                           ELSE DEGREES(ASIN(SIN(@r / 6371.0) / COS(RADIANS(@lat)))) END;
DECLARE @lonMin float = @lng - @dLon, @lonMax float = @lng + @dLon, @lonMin2 float = 999, @lonMax2 float = 998;
IF @dLon >= 180 BEGIN SET @lonMin = -180; SET @lonMax = 180; END
ELSE IF @lonMin < -180 BEGIN SET @lonMin2 = @lonMin + 360; SET @lonMax2 = 180; SET @lonMin = -180; END
ELSE IF @lonMax > 180 BEGIN SET @lonMin2 = -180; SET @lonMax2 = @lonMax - 360; SET @lonMax = 180; END

SELECT d.zaman, d.lokasyon, x.lat, x.lon, d.buyukluk, x.dep
INTO #b
FROM dbo.depremler d
CROSS APPLY (SELECT TRY_CONVERT(float, d.enlem) AS lat, TRY_CONVERT(float, d.boylam) AS lon, TRY_CONVERT(float, d.derinlik) AS dep) x
WHERE d.zaman >= @start AND d.zaman < @endx
  AND x.lat BETWEEN @latMin AND @latMax
  AND (x.lon BETWEEN @lonMin AND @lonMax OR x.lon BETWEEN @lonMin2 AND @lonMax2)
  AND (@minM IS NULL OR d.buyukluk >= @minM) AND (@maxM IS NULL OR d.buyukluk <= @maxM)
  AND (@minD IS NULL OR x.dep >= @minD)      AND (@maxD IS NULL OR x.dep <= @maxD)
OPTION (RECOMPILE);

SELECT b.zaman, b.lokasyon, b.lat, b.lon, b.buyukluk, b.dep, h.km
INTO #r
FROM #b b
CROSS APPLY (SELECT POWER(SIN(RADIANS(b.lat - @lat) / 2), 2)
                  + COS(RADIANS(@lat)) * COS(RADIANS(b.lat)) * POWER(SIN(RADIANS(b.lon - @lng) / 2), 2) AS a) t
CROSS APPLY (SELECT 2 * 6371.0 * ASIN(SQRT(CASE WHEN t.a > 1 THEN 1.0 ELSE t.a END)) AS km) h
WHERE h.km <= @r;
";

        private const string NearbySql = Prefix + @"
SELECT COUNT(*) FROM #r;
SELECT TOP (@limit) zaman, lokasyon, lat, lon, buyukluk, dep, km FROM #r ORDER BY km, zaman DESC;";

        private const string StatsSql = Prefix + @"
SELECT COUNT(*), AVG(buyukluk), MAX(buyukluk), AVG(dep) FROM #r;
SELECT TOP (1) zaman, lokasyon, lat, lon, buyukluk, dep, km FROM #r ORDER BY buyukluk DESC, zaman DESC;";

        private const string DetailSql = @"
SELECT TOP (20) zaman, lokasyon, enlem, boylam, buyukluk, derinlik
FROM dbo.depremler
WHERE zaman = @z
  AND ABS(TRY_CONVERT(float, enlem)  - @lat) < 0.00005
  AND ABS(TRY_CONVERT(float, boylam) - @lng) < 0.00005
  AND ((@m IS NULL AND buyukluk IS NULL) OR ABS(buyukluk - @m) < 0.0001)
ORDER BY zaman;";

        public bool IsReusable { get { return true; } }

        public void ProcessRequest(HttpContext ctx)
        {
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.ContentEncoding = Encoding.UTF8;
            ctx.Response.Cache.SetCacheability(HttpCacheability.NoCache);
            ctx.Response.TrySkipIisCustomErrors = true;   // 4xx/5xx durumlarında IIS JSON gövdesini ezmesin

            Dictionary<string, object> result;
            try
            {
                string action = (ctx.Request.QueryString["action"] ?? "").Trim().ToLowerInvariant();
                switch (action)
                {
                    case "nearby": result = Nearby(ctx.Request); break;
                    case "stats": result = Stats(ctx.Request); break;
                    case "detail": result = Detail(ctx.Request); break;
                    case "report": result = Report(ctx.Request); break;
                    case "grafik": result = Grafik(ctx.Request); break;
                    case "import": result = Import(ctx.Request); break;
                    case "config": result = Config(); break;
                    default: throw new ApiException("Geçersiz action.");
                }
            }
            catch (ApiException ex)
            {
                ctx.Response.StatusCode = ex.Status;
                result = Fail(ex.Message);
            }
            catch (Exception)
            {
                // SQL hata ayrıntısı istemciye verilmez (sunucu loguna yazılabilir)
                ctx.Response.StatusCode = 500;
                result = Fail("Veri alınırken bir hata oluştu.");
            }

            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = int.MaxValue;
            ctx.Response.Write(js.Serialize(result));
        }

        // ---------------- Aksiyonlar ----------------

        private Dictionary<string, object> Nearby(HttpRequest req)
        {
            Q q = ParseQuery(req);
            int total = 0;
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            using (SqlConnection cn = Open())
            using (SqlCommand cmd = new SqlCommand(NearbySql, cn))
            {
                AddCommon(cmd, q);
                P(cmd, "@limit", SqlDbType.Int, q.Limit);
                using (SqlDataReader r = cmd.ExecuteReader())
                {
                    if (r.Read()) { total = r.GetInt32(0); }
                    r.NextResult();
                    while (r.Read()) { list.Add(ReadQuake(r)); }
                }
            }
            Dictionary<string, object> res = Ok();
            Dictionary<string, object> center = new Dictionary<string, object>();
            center["lat"] = q.Lat; center["lng"] = q.Lng;
            res["center"] = center;
            res["radiusKm"] = q.Radius;
            res["totalCount"] = total;
            res["returnedCount"] = list.Count;
            res["earthquakes"] = list;
            return res;
        }

        private Dictionary<string, object> Stats(HttpRequest req)
        {
            Q q = ParseQuery(req);
            Dictionary<string, object> res = Ok();
            using (SqlConnection cn = Open())
            using (SqlCommand cmd = new SqlCommand(StatsSql, cn))
            {
                AddCommon(cmd, q);
                using (SqlDataReader r = cmd.ExecuteReader())
                {
                    r.Read();
                    res["totalCount"] = r.GetInt32(0);
                    res["avgMagnitude"] = Nz(r, 1);
                    res["maxMagnitude"] = Nz(r, 2);
                    res["avgDepth"] = Nz(r, 3);
                    r.NextResult();
                    res["biggest"] = r.Read() ? ReadQuake(r) : null;
                }
            }
            return res;
        }

        private Dictionary<string, object> Detail(HttpRequest req)
        {
            DateTime z;
            string zs = req.QueryString["zaman"];
            if (!DateTime.TryParseExact(zs, new string[] { TimeFmt, "yyyy-MM-dd'T'HH:mm:ss.fff", "yyyy-MM-dd'T'HH:mm:ss.ff", "yyyy-MM-dd'T'HH:mm:ss.f", "yyyy-MM-dd'T'HH:mm:ss" }, Inv, DateTimeStyles.None, out z))
            {
                throw new ApiException("Geçersiz zaman.");
            }
            double lat = ReqDouble(req, "lat", -90, 90);
            double lng = ReqDouble(req, "lng", -180, 180);
            double? mag = OptDouble(req, "mag", -10, 12);

            List<Dictionary<string, object>> rows = new List<Dictionary<string, object>>();
            using (SqlConnection cn = Open())
            using (SqlCommand cmd = new SqlCommand(DetailSql, cn))
            {
                P(cmd, "@z", SqlDbType.DateTime2, z);
                P(cmd, "@lat", SqlDbType.Float, lat);
                P(cmd, "@lng", SqlDbType.Float, lng);
                P(cmd, "@m", SqlDbType.Float, mag);
                using (SqlDataReader r = cmd.ExecuteReader())
                {
                    while (r.Read())
                    {
                        Dictionary<string, object> d = new Dictionary<string, object>();
                        d["zaman"] = r.GetDateTime(0).ToString(TimeFmt, Inv);
                        d["lokasyon"] = r.IsDBNull(1) ? "" : r.GetString(1).Trim();
                        d["enlem"] = r.IsDBNull(2) ? "" : r.GetString(2).Trim();
                        d["boylam"] = r.IsDBNull(3) ? "" : r.GetString(3).Trim();
                        d["buyukluk"] = Nz(r, 4);
                        d["derinlik"] = r.IsDBNull(5) ? null : (object)TryDouble(r.GetString(5));
                        rows.Add(d);
                    }
                }
            }
            Dictionary<string, object> res = Ok();
            res["count"] = rows.Count;
            res["records"] = rows;
            return res;
        }

        private Dictionary<string, object> Report(HttpRequest req)
        {
            Q q = ParseQuery(req);
            bool hasStart = !string.IsNullOrWhiteSpace(req.QueryString["startDate"]);
            bool hasEnd = !string.IsNullOrWhiteSpace(req.QueryString["endDate"]);
            List<object> tables;
            using (SqlConnection cn = Open())
            using (SqlCommand cmd = new SqlCommand("dbo.depremRaporProcedure", cn))
            {
                cmd.CommandType = CommandType.StoredProcedure;
                cmd.CommandTimeout = 120;
                P(cmd, "@enlem", SqlDbType.VarChar, q.Lat.ToString("0.######", Inv));
                P(cmd, "@boylam", SqlDbType.VarChar, q.Lng.ToString("0.######", Inv));
                P(cmd, "@yaricap", SqlDbType.Float, q.Radius);
                P(cmd, "@baslangic", SqlDbType.Date, hasStart ? (object)q.Start : null);
                P(cmd, "@son", SqlDbType.Date, hasEnd ? (object)q.EndExclusive.AddDays(-1) : null);
                P(cmd, "@minBuyukluk", SqlDbType.Float, q.MinM);
                P(cmd, "@topN", SqlDbType.Int, 15);
                using (SqlDataReader r = cmd.ExecuteReader()) { tables = ReadTables(r); }
            }
            Dictionary<string, object> res = Ok();
            res["tables"] = tables;
            return res;
        }

        private Dictionary<string, object> Grafik(HttpRequest req)
        {
            Q q = ParseQuery(req);
            bool hasStart = !string.IsNullOrWhiteSpace(req.QueryString["startDate"]);
            bool hasEnd = !string.IsNullOrWhiteSpace(req.QueryString["endDate"]);
            StringBuilder sb = new StringBuilder();
            try
            {
                using (SqlConnection cn = Open())
                using (SqlCommand cmd = new SqlCommand("dbo.depremGrafikProcedure", cn))
                {
                    cmd.CommandType = CommandType.StoredProcedure;
                    cmd.CommandTimeout = 120;
                    P(cmd, "@enlem", SqlDbType.VarChar, q.Lat.ToString("0.######", Inv));
                    P(cmd, "@boylam", SqlDbType.VarChar, q.Lng.ToString("0.######", Inv));
                    P(cmd, "@yaricap", SqlDbType.Float, q.Radius);
                    P(cmd, "@baslangic", SqlDbType.Date, hasStart ? (object)q.Start : null);
                    P(cmd, "@son", SqlDbType.Date, hasEnd ? (object)q.EndExclusive.AddDays(-1) : null);
                    P(cmd, "@minBuyukluk", SqlDbType.Float, q.MinM);
                    P(cmd, "@topN", SqlDbType.Int, 15);
                    using (SqlDataReader r = cmd.ExecuteReader())
                    {
                        while (r.Read())
                        {
                            if (!r.IsDBNull(0)) { sb.Append(r.GetString(0)); }
                        }
                    }
                }
            }
            catch (SqlException ex)
            {
                throw new ApiException("SQL hatası: " + ex.Message, 500);
            }
            if (sb.Length == 0)
            {
                throw new ApiException("Grafik verisi alınamadı.");
            }
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = int.MaxValue;
            Dictionary<string, object> data = js.Deserialize<Dictionary<string, object>>(sb.ToString());
            Dictionary<string, object> res = Ok();
            res["data"] = data;
            return res;
        }

        private Dictionary<string, object> Config()
        {
            Dictionary<string, object> res = Ok();
            res["maxRadiusKm"] = MaxRadiusKm;
            res["maxLimit"] = MaxLimit;
            return res;
        }

        // Şifre web.config > appSettings > "sifre" ile eşleşirse depremVerisiniCek çalışır.
        private Dictionary<string, object> Import(HttpRequest req)
        {
            if (!string.Equals(req.HttpMethod, "POST", StringComparison.OrdinalIgnoreCase)) { throw new ApiException("Bu işlem için POST gerekir.", 405); }
            string expected = ConfigurationManager.AppSettings["sifre"];
            if (string.IsNullOrEmpty(expected)) { throw new ApiException("web.config içinde 'sifre' tanımlı değil.", 500); }
            if (!string.Equals(req.Form["sifre"] ?? "", expected, StringComparison.Ordinal))
            {
                System.Threading.Thread.Sleep(700);   // deneme-yanılmayı yavaşlat
                throw new ApiException("Şifre hatalı.", 403);
            }
            DateTime b = FormDate(req, "baslangic"), e = FormDate(req, "son");
            if (b > e) { throw new ApiException("Başlangıç tarihi bitiş tarihinden büyük olamaz."); }
            if ((e.Year - b.Year) * 12 + e.Month - b.Month >= 120) { throw new ApiException("En fazla 120 aylık aralık çekilebilir."); }

            List<object> tables;
            using (SqlConnection cn = Open())
            using (SqlCommand cmd = new SqlCommand("dbo.depremVerisiniCek", cn))
            {
                cmd.CommandType = CommandType.StoredProcedure;
                cmd.CommandTimeout = 900;
                P(cmd, "@baslangic", SqlDbType.Date, b);
                P(cmd, "@son", SqlDbType.Date, e);
                using (SqlDataReader r = cmd.ExecuteReader()) { tables = ReadTables(r); }
            }
            Dictionary<string, object> res = Ok();
            res["tables"] = tables;
            return res;
        }

        private static DateTime FormDate(HttpRequest req, string name)
        {
            DateTime d;
            if (!DateTime.TryParseExact(req.Form[name] ?? "", "yyyy-MM-dd", Inv, DateTimeStyles.None, out d)) { throw new ApiException(name + " geçersiz (yyyy-MM-dd)."); }
            return d;
        }

        // Tüm sonuç kümelerini {columns, rows} olarak okur
        private static List<object> ReadTables(SqlDataReader r)
        {
            List<object> tables = new List<object>();
            do
            {
                List<string> cols = new List<string>();
                for (int i = 0; i < r.FieldCount; i++) { cols.Add(r.GetName(i)); }
                List<object> rows = new List<object>();
                while (r.Read())
                {
                    object[] row = new object[r.FieldCount];
                    for (int i = 0; i < row.Length; i++) { row[i] = Jv(r.GetValue(i)); }
                    rows.Add(row);
                }
                Dictionary<string, object> t = new Dictionary<string, object>();
                t["columns"] = cols;
                t["rows"] = rows;
                tables.Add(t);
            } while (r.NextResult());
            return tables;
        }

        private static object Jv(object v)
        {
            if (v == null || v == DBNull.Value) { return null; }
            if (v is DateTime) { return ((DateTime)v).ToString(TimeFmt, Inv); }
            if (v is decimal) { return (double)(decimal)v; }
            return v;
        }

        // ---------------- Yardımcılar ----------------

        private static Dictionary<string, object> ReadQuake(SqlDataReader r)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["zaman"] = r.GetDateTime(0).ToString(TimeFmt, Inv);
            d["lokasyon"] = r.IsDBNull(1) ? "" : r.GetString(1).Trim();
            d["enlem"] = r.GetDouble(2);
            d["boylam"] = r.GetDouble(3);
            d["buyukluk"] = Nz(r, 4);
            d["derinlik"] = Nz(r, 5);
            d["distanceKm"] = Math.Round(r.GetDouble(6), 2);
            return d;
        }

        private static object Nz(SqlDataReader r, int i)
        {
            return r.IsDBNull(i) ? null : r.GetValue(i);
        }

        private static object TryDouble(string s)
        {
            double v;
            return double.TryParse(s, NumberStyles.Float, Inv, out v) ? (object)v : null;
        }

        private static SqlConnection Open()
        {
            ConnectionStringSettings cs = ConfigurationManager.ConnectionStrings["DepremDB"];
            if (cs == null) { throw new InvalidOperationException("DepremDB connection string bulunamadı."); }
            SqlConnection cn = new SqlConnection(cs.ConnectionString);
            cn.Open();
            return cn;
        }

        private static void P(SqlCommand cmd, string name, SqlDbType type, object value)
        {
            SqlParameter p = cmd.Parameters.Add(name, type);
            // dbo.depremler.zaman DATETIME2(4) ile aynı hassasiyeti kullan.
            if (type == SqlDbType.DateTime2)
            {
                p.Scale = 4;
            }
            p.Value = value == null ? (object)DBNull.Value : value;
        }

        private static void AddCommon(SqlCommand cmd, Q q)
        {
            cmd.CommandTimeout = 60;
            P(cmd, "@lat", SqlDbType.Float, q.Lat);
            P(cmd, "@lng", SqlDbType.Float, q.Lng);
            P(cmd, "@r", SqlDbType.Float, q.Radius);
            P(cmd, "@start", SqlDbType.DateTime2, q.Start);
            P(cmd, "@endx", SqlDbType.DateTime2, q.EndExclusive);
            P(cmd, "@minM", SqlDbType.Float, q.MinM);
            P(cmd, "@maxM", SqlDbType.Float, q.MaxM);
            P(cmd, "@minD", SqlDbType.Float, q.MinD);
            P(cmd, "@maxD", SqlDbType.Float, q.MaxD);
        }

        private static Q ParseQuery(HttpRequest req)
        {
            Q q = new Q();
            q.Lat = ReqDouble(req, "lat", -90, 90);
            q.Lng = ReqDouble(req, "lng", -180, 180);
            q.Radius = ReqDouble(req, "radiusKm", 0.1, 100000);
            if (q.Radius > MaxRadiusKm) { throw new ApiException(LimitMsg()); }
            q.MinM = OptDouble(req, "minMagnitude", -10, 12);
            q.MaxM = OptDouble(req, "maxMagnitude", -10, 12);
            q.MinD = OptDouble(req, "minDepth", 0, 1000);
            q.MaxD = OptDouble(req, "maxDepth", 0, 1000);
            if (q.MinM.HasValue && q.MaxM.HasValue && q.MinM.Value > q.MaxM.Value) { throw new ApiException("Min büyüklük, max büyüklükten büyük olamaz."); }
            if (q.MinD.HasValue && q.MaxD.HasValue && q.MinD.Value > q.MaxD.Value) { throw new ApiException("Min derinlik, max derinlikten büyük olamaz."); }

            q.Start = OptDate(req, "startDate", new DateTime(1, 1, 1));
            q.EndExclusive = OptDate(req, "endDate", new DateTime(2099, 12, 31)).AddDays(1);
            if (q.Start >= q.EndExclusive) { throw new ApiException("Başlangıç tarihi bitiş tarihinden büyük olamaz."); }

            double lim = OptDouble(req, "limit", 1, 100000000) ?? Math.Min(DefaultLimit, MaxLimit);
            if (lim > MaxLimit) { throw new ApiException(LimitMsg()); }
            q.Limit = (int)lim;
            return q;
        }

        private static double ReqDouble(HttpRequest req, string name, double min, double max)
        {
            double? v = OptDouble(req, name, min, max);
            if (!v.HasValue) { throw new ApiException(name + " zorunludur."); }
            return v.Value;
        }

        private static double? OptDouble(HttpRequest req, string name, double min, double max)
        {
            string s = req.QueryString[name];
            if (string.IsNullOrWhiteSpace(s)) { return null; }
            double v;
            if (!double.TryParse(s, NumberStyles.Float, Inv, out v) || double.IsNaN(v) || double.IsInfinity(v))
            {
                throw new ApiException(name + " geçersiz.");
            }
            if (v < min || v > max) { throw new ApiException(name + " " + min.ToString(Inv) + " ile " + max.ToString(Inv) + " arasında olmalı."); }
            return v;
        }

        private static DateTime OptDate(HttpRequest req, string name, DateTime def)
        {
            string s = req.QueryString[name];
            if (string.IsNullOrWhiteSpace(s)) { return def; }
            DateTime d;
            if (!DateTime.TryParseExact(s, "yyyy-MM-dd", Inv, DateTimeStyles.None, out d)) { throw new ApiException(name + " geçersiz (yyyy-MM-dd)."); }
            return d;
        }

        private static Dictionary<string, object> Ok()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["success"] = true;
            return d;
        }

        private static Dictionary<string, object> Fail(string msg)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["success"] = false;
            d["message"] = msg;
            return d;
        }
    }
}

CREATE OR ALTER PROCEDURE [dbo].[depremHaritasiHazirla]
/*
-- 3 KML birden:
EXEC depremHaritasiHazirla @enlem = 40.8670004820813, @boylam = 34.566999340605314, @cap = 150, @siddet = 3

-- Sadece biri (1: Büyüklük, 2: Zaman, 3: Konum odaklı):
EXEC depremHaritasiHazirla @cap = 100, @siddet = 4, @hangisi = 3, @topN = 30

KML 1 - Büyüklük Haritası : büyüklük sınıfına göre klasörler (Google Earth'te sınıf sınıf aç/kapat)
KML 2 - Zaman Haritası    : yıla göre klasörler + zaman çubuğu; renk = ne kadar yeni, boyut = büyüklük
KML 3 - Konum Haritası    : merkez + mesafe halkaları + en büyük N + merkeze en yakın N (konumda hissedilen ile)

Not: depremSiddetFn (depremRaporProcedure ile gelen fonksiyon) kullanılır.
*/
     @enlem   FLOAT   = 40.8670004820813
    ,@boylam  FLOAT   = 34.566999340605314
    ,@cap     FLOAT   = 150        -- km
    ,@siddet  FLOAT   = 4          -- minimum büyüklük
    ,@hangisi TINYINT = NULL       -- NULL: hepsi, 1/2/3: sadece o KML
    ,@topN    INT     = 20         -- KML 3 listeleri
    ,@azalim  FLOAT   = 2.4        -- hissedilen büyüklük katsayısı
AS
BEGIN
	SET NOCOUNT ON;

	DECLARE @enlemTxt  varchar(50) = CONVERT(varchar(50), @enlem,  3)
	       ,@boylamTxt varchar(50) = CONVERT(varchar(50), @boylam, 3)
	       ,@dLat float = @cap / 111.0 * 1.2
	       ,@dLon float = @cap / (111.0 * COS(RADIANS(@enlem))) * 1.2;

	/* ---------- Aday kayıtlar (mesafe bir kez hesaplanır) ---------- */
	SELECT t.zaman
	      ,RTRIM(t.lokasyon)               AS lokasyon
	      ,t.enlem  AS enlem_txt
	      ,t.boylam AS boylam_txt
	      ,t.buyukluk
	      ,TRY_CONVERT(float, t.derinlik)  AS derinlik
	      ,CAST(NULL AS float)             AS mesafe
	      ,CAST(NULL AS float)             AS hissedilen
	      ,CAST(NULL AS tinyint)           AS sinif
	      ,CAST(NULL AS tinyint)           AS boyut
	      ,CAST(NULL AS tinyint)           AS yas
	      ,CAST(NULL AS varchar(60))       AS ad
	      ,CAST(NULL AS nvarchar(max))     AS aciklama
	      ,CAST(NULL AS varchar(80))       AS nokta
	INTO #d
	FROM depremler t
	WHERE TRY_CONVERT(float, t.enlem)  BETWEEN @enlem  - @dLat AND @enlem  + @dLat
	  AND TRY_CONVERT(float, t.boylam) BETWEEN @boylam - @dLon AND @boylam + @dLon
	  AND t.buyukluk >= @siddet;

	UPDATE #d SET mesafe = dbo.mesafeHesaplaFn(@enlemTxt, @boylamTxt, enlem_txt, boylam_txt);
	DELETE #d WHERE mesafe IS NULL OR mesafe > @cap;

	IF NOT EXISTS (SELECT 1 FROM #d)
	BEGIN
		SELECT 'Bu koordinat / yarıçap / büyüklükte deprem kaydı yok.' AS Mesaj;
		DROP TABLE #d;
		RETURN;
	END

	DECLARE @sonZaman datetime = (SELECT MAX(zaman) FROM #d);

	/* ---------- Sınıf, hissedilen, açıklama ---------- */
	UPDATE d SET
	     hissedilen = CASE WHEN h.R <= 10 THEN d.buyukluk
	                       ELSE CASE WHEN d.buyukluk - @azalim * LOG10(h.R / 10.0) < 0 THEN 0
	                                 ELSE ROUND(d.buyukluk - @azalim * LOG10(h.R / 10.0), 1) END END
	    ,sinif = CASE WHEN d.buyukluk < 3.5 THEN 0 WHEN d.buyukluk < 4 THEN 1 WHEN d.buyukluk < 5 THEN 2
	                  WHEN d.buyukluk < 6 THEN 3 WHEN d.buyukluk < 6.5 THEN 4 ELSE 5 END
	    ,boyut = CASE WHEN d.buyukluk < 4 THEN 0 WHEN d.buyukluk < 5 THEN 1 ELSE 2 END
	    ,yas   = CASE WHEN DATEDIFF(DAY, d.zaman, @sonZaman) <= 365  THEN 0
	                  WHEN DATEDIFF(DAY, d.zaman, @sonZaman) <= 1826 THEN 1
	                  WHEN DATEDIFF(DAY, d.zaman, @sonZaman) <= 3652 THEN 2
	                  WHEN DATEDIFF(DAY, d.zaman, @sonZaman) <= 7305 THEN 3 ELSE 4 END
	    ,nokta = d.boylam_txt + ',' + d.enlem_txt + ',0'
	FROM #d d
	CROSS APPLY (SELECT SQRT(d.mesafe * d.mesafe + POWER(ISNULL(d.derinlik, 10), 2)) AS R) h;

	UPDATE d SET
	     ad = CONCAT('M', d.buyukluk, ' (~', d.hissedilen, ')')
	    ,aciklama = CONCAT('<description><![CDATA['
	        ,'Zaman: ', CONVERT(varchar(19), d.zaman, 120), '<br/>'
	        ,'Büyüklük: ', d.buyukluk, '<br/>'
	        ,'Lokasyon: ', d.lokasyon, '<br/>'
	        ,'Derinlik: ', d.derinlik, ' km<br/>'
	        ,'Mesafe: ', CAST(ROUND(d.mesafe, 1) AS decimal(10,1)), ' km<br/>'
	        ,'<b>Konumda hissedilen:</b> ~', d.hissedilen, ' (', s.Siddet, ' - ', s.Aciklama, ')<br/><br/>'
	        ,'<b>Fay Kırılma Uzunluğu:</b> ',
	            CASE WHEN d.buyukluk < 4 THEN '0.1-1 km' WHEN d.buyukluk < 5 THEN '1-5 km' WHEN d.buyukluk < 6 THEN '5-15 km'
	                 WHEN d.buyukluk < 6.5 THEN '15-40 km' WHEN d.buyukluk < 7 THEN '40-60 km' ELSE '60+ km' END, '<br/>'
	        ,'<b>Tanım:</b> ',
	            CASE WHEN d.buyukluk < 4 THEN 'Küçük Deprem' WHEN d.buyukluk < 5 THEN 'Hafif Deprem' WHEN d.buyukluk < 6 THEN 'Orta Şiddetli'
	                 WHEN d.buyukluk < 6.5 THEN 'Şiddetli' WHEN d.buyukluk < 7 THEN 'Çok Şiddetli' ELSE 'Yıkıcı Deprem' END, '<br/>'
	        ,'<b>Etki:</b> ',
	            CASE WHEN d.buyukluk < 4 THEN 'Genellikle hissedilmez' WHEN d.buyukluk < 5 THEN 'Hissedilir, zarar az'
	                 WHEN d.buyukluk < 6 THEN 'Küçük yapısal hasarlar olabilir' WHEN d.buyukluk < 6.5 THEN 'Önemli hasarlar oluşabilir'
	                 WHEN d.buyukluk < 7 THEN 'Ağır hasarlar, bina yıkımları' ELSE 'Büyük çaplı yıkım, yüzey kırığı oluşur' END
	        ,']]></description>')
	FROM #d d
	CROSS APPLY dbo.depremSiddetFn(d.hissedilen) s;

	/* ---------- Ortak stiller ---------- */
	DECLARE @stil nvarchar(max) =
	(
	    SELECT CONCAT('<Style id="', i.id, '"><IconStyle>'
	                 ,ISNULL('<color>' + i.col + '</color>', ''), '<scale>', i.sc, '</scale>'
	                 ,'<Icon><href>', i.href, '</href></Icon></IconStyle></Style>')
	    FROM (
	        -- m0..m5 : büyüklük sınıfı
	        SELECT 'm0' id, 'http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png' href, 0.5 sc, 'ffbdbdbd' col
	        UNION ALL SELECT 'm1', 'http://maps.google.com/mapfiles/kml/paddle/grn-blank.png', 0.8, NULL
	        UNION ALL SELECT 'm2', 'http://maps.google.com/mapfiles/kml/paddle/blu-blank.png', 1.0, NULL
	        UNION ALL SELECT 'm3', 'http://maps.google.com/mapfiles/kml/paddle/ylw-blank.png', 1.1, NULL
	        UNION ALL SELECT 'm4', 'http://maps.google.com/mapfiles/kml/paddle/red-blank.png', 1.2, NULL
	        UNION ALL SELECT 'm5', 'http://maps.google.com/mapfiles/kml/paddle/wht-blank.png', 1.3, NULL
	        -- zXY : X = yaş (renk), Y = boyut
	        UNION ALL
	        SELECT CONCAT('z', b.n, s.n)
	              ,'http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png'
	              ,CHOOSE(s.n + 1, 0.5, 0.8, 1.2)
	              ,CHOOSE(b.n + 1, 'ff0000ff', 'ff0080ff', 'ff00ffff', 'ffffbf00', 'ffbdbdbd')
	        FROM (VALUES (0),(1),(2),(3),(4)) b(n) CROSS JOIN (VALUES (0),(1),(2)) s(n)
	        -- merkez
	        UNION ALL SELECT 'mrk', 'http://maps.google.com/mapfiles/kml/shapes/target.png', 1.3, NULL
	    ) i
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)')
	+ (
	    SELECT CONCAT('<Style id="r', r.i, '"><LineStyle><color>', r.col, '</color><width>2</width></LineStyle></Style>')
	    FROM (VALUES (1,'ff00ff00'),(2,'ff00ffff'),(3,'ff0080ff'),(4,'ff0000ff'),(5,'ff800080')) r(i, col)
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)');

	DECLARE @bas nvarchar(max) = N'<kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
	       ,@son nvarchar(max) = N'</Document></kml>'
	       ,@k1 nvarchar(max), @k2 nvarchar(max), @k3 nvarchar(max);

	/* ================= KML 1: BÜYÜKLÜK HARİTASI ================= */
	IF @hangisi IS NULL OR @hangisi = 1
	SET @k1 = @bas + CONCAT('<name>Deprem - Büyüklük Haritası (M', @siddet, '+ / ', @cap, ' km)</name>') + @stil +
	(
	    SELECT CONCAT('<Folder><name>', c.ad, ' (', c.adet, ')</name>',
	        (SELECT CONCAT('<Placemark><name>M', p.buyukluk, '</name>', p.aciklama,
	                       '<styleUrl>#m', p.sinif, '</styleUrl><Point><coordinates>', p.nokta, '</coordinates></Point></Placemark>')
	         FROM #d p WHERE p.sinif = c.sinif
	         ORDER BY p.buyukluk DESC, p.zaman DESC
	         FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'),
	        '</Folder>')
	    FROM (
	        SELECT d.sinif, n.ad, COUNT(*) AS adet
	        FROM #d d
	        JOIN (VALUES (0,'M 3.5 alti - Cok kucuk'),(1,'M 3.5-3.9 - Kucuk'),(2,'M 4.0-4.9 - Hafif'),
	                     (3,'M 5.0-5.9 - Orta siddetli'),(4,'M 6.0-6.4 - Siddetli'),(5,'M 6.5 ve uzeri - Yikici')) n(sinif, ad)
	          ON n.sinif = d.sinif
	        GROUP BY d.sinif, n.ad
	    ) c
	    ORDER BY c.sinif DESC
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)') + @son;

	/* ================= KML 2: ZAMAN HARİTASI ================= */
	IF @hangisi IS NULL OR @hangisi = 2
	SET @k2 = @bas + CONCAT('<name>Deprem - Zaman Haritası (M', @siddet, '+ / ', @cap, ' km)</name>',
	                        '<description>Renk: kirmizi son 1 yil, turuncu 1-5 yil, sari 5-10 yil, mavi 10-20 yil, gri 20+ yil. Boyut: buyukluk.</description>') + @stil +
	(
	    SELECT CONCAT('<Folder><name>', y.yil, ' (', y.adet, ')</name>',
	        (SELECT CONCAT('<Placemark><name>M', p.buyukluk, '</name>', p.aciklama,
	                       '<TimeStamp><when>', CONVERT(varchar(19), p.zaman, 126), 'Z</when></TimeStamp>',
	                       '<styleUrl>#z', p.yas, p.boyut, '</styleUrl><Point><coordinates>', p.nokta, '</coordinates></Point></Placemark>')
	         FROM #d p WHERE YEAR(p.zaman) = y.yil
	         ORDER BY p.zaman DESC
	         FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'),
	        '</Folder>')
	    FROM (SELECT YEAR(zaman) AS yil, COUNT(*) AS adet FROM #d GROUP BY YEAR(zaman)) y
	    ORDER BY y.yil DESC
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)') + @son;

	/* ================= KML 3: KONUM ODAKLI HARİTA ================= */
	IF @hangisi IS NULL OR @hangisi = 3
	SET @k3 = @bas + CONCAT('<name>Deprem - Konum Haritası (', @cap, ' km)</name>') + @stil +
	CONCAT('<Placemark><name>Merkez</name><styleUrl>#mrk</styleUrl><Point><coordinates>', @boylamTxt, ',', @enlemTxt, ',0</coordinates></Point></Placemark>') +
	'<Folder><name>Mesafe Halkalari</name>' +
	(
	    SELECT CONCAT('<Placemark><name>', CAST(@cap * r.i / 5 AS decimal(10,1)), ' km</name><styleUrl>#r', r.i,
	                  '</styleUrl><LineString><tessellate>1</tessellate><coordinates>',
	        (SELECT CONCAT(CAST(@boylam + (@cap * r.i / 5) / (111.32 * COS(RADIANS(@enlem))) * SIN(RADIANS(a.a)) AS decimal(10,5)), ',',
	                       CAST(@enlem  + (@cap * r.i / 5) / 111.32 * COS(RADIANS(a.a)) AS decimal(10,5)), ',0 ')
	         FROM (SELECT TOP (73) (ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) - 1) * 5 AS a FROM sys.all_objects) a
	         ORDER BY a.a
	         FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'),
	        '</coordinates></LineString></Placemark>')
	    FROM (VALUES (1),(2),(3),(4),(5)) r(i)
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)') + '</Folder>' +
	CONCAT('<Folder><name>En Buyuk ', @topN, ' Deprem</name>',
	(
	    SELECT CONCAT('<Placemark><name>', p.ad, '</name>', p.aciklama,
	                  '<styleUrl>#m', p.sinif, '</styleUrl><Point><coordinates>', p.nokta, '</coordinates></Point></Placemark>')
	    FROM (SELECT TOP (@topN) * FROM #d ORDER BY buyukluk DESC, zaman DESC) p
	    ORDER BY p.buyukluk DESC, p.zaman DESC
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)'), '</Folder>') +
	CONCAT('<Folder><name>Merkeze En Yakin ', @topN, ' Deprem</name>',
	(
	    SELECT CONCAT('<Placemark><name>', p.ad, '</name>', p.aciklama,
	                  '<styleUrl>#m', p.sinif, '</styleUrl><Point><coordinates>', p.nokta, '</coordinates></Point></Placemark>')
	    FROM (SELECT TOP (@topN) * FROM #d ORDER BY mesafe, zaman DESC) p
	    ORDER BY p.mesafe, p.zaman DESC
	    FOR XML PATH(''), TYPE
	).value('.', 'nvarchar(max)'), '</Folder>') + @son;

	/* ---------- Sonuç: xml tipinde (65.535 karakter sınırı yok) ---------- */
	SELECT v.no AS [No], v.ad AS [KML Adı], CAST(v.icerik AS xml) AS [KML]
	FROM (VALUES (1, N'Buyukluk_Haritasi', @k1)
	            ,(2, N'Zaman_Haritasi',     @k2)
	            ,(3, N'Konum_Haritasi',     @k3)) v(no, ad, icerik)
	WHERE v.icerik IS NOT NULL
	ORDER BY v.no;

	DROP TABLE #d;
END
GO
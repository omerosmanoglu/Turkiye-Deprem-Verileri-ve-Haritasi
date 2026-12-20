CREATE OR ALTER PROCEDURE [dbo].[depremGrafikProcedure]
/*
-- Örnek:
EXEC dbo.depremGrafikProcedure
     @enlem  = '40.8670004820813'
    ,@boylam = '34.566999340605314'
    ,@yaricap = 50                -- km
    ,@baslangic = NULL            -- M.Ö. 550 için '0001-01-01 00:00:00.9450'
    ,@son = NULL
    ,@minBuyukluk = NULL
    ,@topN = 15
    ,@azalim = 2.4                -- uzaklıkla azalma katsayısı (büyüklüğü hissedilene çevirir)

Dönen JSON alanları (tek procedure, 6 grafik):
 1) yillik          : Yıllık Deprem Analizi (çizgi grafik + detay)
 2) buyuklukDagilimi: Büyüklük Dağılımı
 3) aylikYogunluk   : Aylık Deprem Yoğunluğu
 4) zamanCizelgesi  : X-Y Deprem Zaman Çizelgesi (en fazla 2000 kayıt, performans için)
 5) mesafeAnalizi   : Mesafeye göre en küçük, en büyük, ortalama büyüklükler
 6) saatlikDagilim  : Depremler Günün Hangi Saatinde Oluyor? (Gece mi gündüz mü?)
*/
     @enlem        varchar(50)   = '40.8670004820813'
    ,@boylam       varchar(50)   = '34.566999340605314'
    ,@yaricap      float         = 50
    ,@baslangic    datetime2(4)  = NULL
    ,@son          datetime2(4)  = NULL
    ,@minBuyukluk  float         = NULL
    ,@topN         int           = 15
    ,@azalim       float         = 2.4
AS
BEGIN
	SET NOCOUNT ON;

	SET @enlem  = REPLACE(@enlem,  ',', '.');
	SET @boylam = REPLACE(@boylam, ',', '.');

	DECLARE @lat float = TRY_CONVERT(float, @enlem)
	       ,@lon float = TRY_CONVERT(float, @boylam);

	IF @lat IS NULL OR @lon IS NULL
	BEGIN
		SELECT (
			SELECT CAST(0 AS bit) AS ok
			      ,N'Enlem/boylam sayısal olmalı (nokta ile).' AS mesaj
			FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
		) AS jsonResult;
		RETURN;
	END

	DECLARE @dLat float = @yaricap / 111.0 * 1.2
	       ,@dLon float = @yaricap / (111.0 * COS(RADIANS(@lat))) * 1.2;

	-- Bitiş sınırı: M.Ö. ise sadece o yıla kadar, değilse gün sonuna kadar
	DECLARE @sonSinir datetime2(4) =
		CASE WHEN @son > '0001-01-01' AND @son < '0001-01-01 00:00:01'
		     THEN DATEADD(MICROSECOND, 100, @son)
		     ELSE DATEADD(DAY, 1, CAST(CAST(@son AS date) AS datetime2(4)))
		END;

	SELECT t.zaman
	      ,z.yil    -- M.Ö. negatif
	      ,CASE WHEN z.yil < 0 THEN z.yil + 1
	            ELSE z.yil + (DATEPART(DAYOFYEAR, t.zaman) - 1) / 365.25 END AS ondalikYil
	      ,t.lokasyon
	      ,t.enlem  AS enlem_txt
	      ,t.boylam AS boylam_txt
	      ,TRY_CONVERT(float, t.enlem)    AS enlem
	      ,TRY_CONVERT(float, t.boylam)   AS boylam
	      ,t.buyukluk
	      ,TRY_CONVERT(float, t.derinlik) AS derinlik
	      ,CAST(NULL AS float)            AS mesafe
	      ,CAST(NULL AS float)            AS hissedilen
	INTO #d
	FROM dbo.depremler t
	CROSS APPLY (SELECT CASE WHEN t.zaman > '0001-01-01' AND t.zaman < '0001-01-01 00:00:01'
	                         THEN DATEPART(MICROSECOND, t.zaman) / 100 - 10000
	                         ELSE YEAR(t.zaman) END AS yil) z
	WHERE TRY_CONVERT(float, t.enlem)  BETWEEN @lat - @dLat AND @lat + @dLat
	  AND TRY_CONVERT(float, t.boylam) BETWEEN @lon - @dLon AND @lon + @dLon
	  AND (@baslangic   IS NULL OR t.zaman >= @baslangic)
	  AND (@son         IS NULL OR t.zaman <  @sonSinir)
	  AND (@minBuyukluk IS NULL OR t.buyukluk >= @minBuyukluk);

	UPDATE #d SET mesafe = dbo.mesafeHesaplaFn(@enlem, @boylam, enlem_txt, boylam_txt);
	DELETE #d WHERE mesafe IS NULL OR mesafe > @yaricap;

	-- Konumda hissedilen büyüklük (hiposantr uzaklığına göre azalım)
	UPDATE d SET hissedilen = CASE WHEN d.buyukluk IS NULL THEN NULL
	                               WHEN h.R <= 10 THEN d.buyukluk
	                               ELSE CASE WHEN d.buyukluk - @azalim * LOG10(h.R / 10.0) < 0 THEN 0
	                                         ELSE ROUND(d.buyukluk - @azalim * LOG10(h.R / 10.0), 1) END
	                          END
	FROM #d d
	CROSS APPLY (SELECT SQRT(d.mesafe * d.mesafe + POWER(ISNULL(d.derinlik, 10), 2)) AS R) h;

	IF NOT EXISTS (SELECT 1 FROM #d)
	BEGIN
		SELECT (
			SELECT CAST(0 AS bit) AS ok
			      ,N'Bu koordinat / yarıçap / tarih aralığında deprem kaydı yok.' AS mesaj
			FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
		) AS jsonResult;
		DROP TABLE #d;
		RETURN;
	END

	/* 6 grafiği tek FOR JSON PATH nesnesinde döndür */
	SELECT (
		SELECT
			 CAST(1 AS bit) AS ok
			,(SELECT COUNT(*) FROM #d) AS toplamDeprem

			/* ========== 1) YILLIK DEPREM ANALİZİ ========== */
			,JSON_QUERY(ISNULL((
				SELECT y.yil
				      ,CASE WHEN y.yil < 0 THEN CONCAT(N'M.Ö. ', -y.yil)
				            ELSE CAST(y.yil AS nvarchar(10)) END AS yilEtiket
				      ,y.depremSayisi
				      ,y.buyuklukOrt
				      ,y.buyuklukMax
				      ,y.m4Ustu
				      ,y.derinlikOrt
				      ,y.mesafeOrt
				      ,y.konumHissedilen
				      ,sh.Siddet + ' - ' + sh.Aciklama AS hissedilenSiddet
				      ,sm.Siddet + ' - ' + sm.Aciklama AS tahminiEtki
				      ,CAST((y.depremSayisi - LAG(y.depremSayisi) OVER (ORDER BY y.yil)) * 100.0
				            / NULLIF(LAG(y.depremSayisi) OVER (ORDER BY y.yil), 0) AS decimal(10,1)) AS degisimYuzde
				FROM (
				    SELECT yil
				          ,COUNT(*)                                       AS depremSayisi
				          ,ROUND(AVG(buyukluk), 2)                        AS buyuklukOrt
				          ,ROUND(MAX(buyukluk), 2)                        AS buyuklukMax
				          ,SUM(CASE WHEN buyukluk >= 4 THEN 1 ELSE 0 END) AS m4Ustu
				          ,ROUND(AVG(derinlik), 1)                        AS derinlikOrt
				          ,ROUND(AVG(mesafe), 1)                          AS mesafeOrt
				          ,ROUND(MAX(hissedilen), 1)                      AS konumHissedilen
				    FROM #d
				    GROUP BY yil
				) y
				CROSS APPLY dbo.depremSiddetFn(y.konumHissedilen) sh
				CROSS APPLY dbo.depremSiddetFn(y.buyuklukMax)     sm
				ORDER BY y.yil
				FOR JSON PATH
			), N'[]')) AS yillik

			/* ========== 2) BÜYÜKLÜK DAĞILIMI ========== */
			,JSON_QUERY(ISNULL((
				SELECT ISNULL(k.sira, 99)                               AS sira
				      ,ISNULL(k.aralik, N'Belirsiz')                    AS aralik
				      ,ISNULL(k.siddet, N'-')                           AS siddet
				      ,ISNULL(k.etki,   N'Büyüklük belirsiz')           AS etki
				      ,COUNT(*)                                         AS depremSayisi
				      ,CAST(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER () AS decimal(5,2)) AS yuzde
				FROM #d d
				LEFT JOIN (VALUES
				     (1, N'0.0 - 1.9',    0.0, 2.0,  N'I',      N'Hemen hemen hiç hissedilmez')
				    ,(2, N'2.0 - 2.9',    2.0, 3.0,  N'I',      N'Hemen hemen hiç hissedilmez')
				    ,(3, N'3.0 - 3.9',    3.0, 4.0,  N'II-III', N'Üst katlarda hissedilir; duran araçlar hafif sallanır')
				    ,(4, N'4.0 - 4.9',    4.0, 5.0,  N'IV-V',   N'Binadaki herkes hisseder; eşyalar titrer, gece uyandırır')
				    ,(5, N'5.0 - 5.9',    5.0, 6.0,  N'VI-VII', N'Herkes hisseder, korku verir; zayıf yapılarda hasar')
				    ,(6, N'6.0+',         6.0, 99.0, N'VIII+',  N'Normal yapılarda orta, zayıf yapılarda büyük hasar')
				) k(sira, aralik, alt, ust, siddet, etki)
				  ON d.buyukluk >= k.alt AND d.buyukluk < k.ust
				GROUP BY ISNULL(k.sira, 99), ISNULL(k.aralik, N'Belirsiz'), ISNULL(k.siddet, N'-'), ISNULL(k.etki, N'Büyüklük belirsiz')
				ORDER BY 1
				FOR JSON PATH
			), N'[]')) AS buyuklukDagilimi

			/* ========== 3) AYLIK DEPREM YOĞUNLUĞU ========== */
			,JSON_QUERY(ISNULL((
				SELECT m.ayNo
				      ,m.ayAd AS ay
				      ,ISNULL(a.depremSayisi, 0) AS depremSayisi
				      ,a.buyuklukOrt
				      ,a.buyuklukMax
				      ,CAST(ISNULL(a.depremSayisi, 0) * 100.0 / NULLIF(SUM(ISNULL(a.depremSayisi, 0)) OVER (), 0) AS decimal(5,2)) AS yuzde
				FROM (VALUES
				     (1, N'Ocak'), (2, N'Şubat'), (3, N'Mart'), (4, N'Nisan')
				    ,(5, N'Mayıs'), (6, N'Haziran'), (7, N'Temmuz'), (8, N'Ağustos')
				    ,(9, N'Eylül'), (10, N'Ekim'), (11, N'Kasım'), (12, N'Aralık')
				) m(ayNo, ayAd)
				LEFT JOIN (
				    SELECT MONTH(zaman) AS ayNo
				          ,COUNT(*) AS depremSayisi
				          ,ROUND(AVG(buyukluk), 2) AS buyuklukOrt
				          ,ROUND(MAX(buyukluk), 2) AS buyuklukMax
				    FROM #d
				    WHERE NOT (zaman > '0001-01-01' AND zaman < '0001-01-01 00:00:01')
				    GROUP BY MONTH(zaman)
				) a ON a.ayNo = m.ayNo
				ORDER BY m.ayNo
				FOR JSON PATH
			), N'[]')) AS aylikYogunluk

			/* ========== 4) X-Y DEPREM ZAMAN ÇİZELGESİ ========== */
			,JSON_QUERY(ISNULL((
				SELECT TOP (2000)
				       dbo.depremZamanFn(zaman) AS tarih
				      ,yil
				      ,ROUND(ondalikYil, 4)     AS ondalikYil
				      ,ROUND(buyukluk, 2)       AS buyukluk
				      ,ROUND(derinlik, 1)       AS derinlik
				      ,ROUND(mesafe, 1)         AS mesafe
				      ,ROUND(hissedilen, 1)     AS hissedilen
				      ,RTRIM(lokasyon)          AS lokasyon
				FROM #d
				WHERE buyukluk IS NOT NULL
				ORDER BY ondalikYil ASC, buyukluk DESC
				FOR JSON PATH
			), N'[]')) AS zamanCizelgesi

			/* ========== 5) MESAFEYE GÖRE MIN / ORT / MAX BÜYÜKLÜK ========== */
			,JSON_QUERY(ISNULL((
				SELECT h.band
				      ,CONCAT(CAST(h.band * @yaricap / 5 AS decimal(10,1)), ' - ',
				              CAST((h.band + 1) * @yaricap / 5 AS decimal(10,1)), ' km') AS aralik
				      ,COUNT(*)                   AS depremSayisi
				      ,ROUND(MIN(h.buyukluk), 2)  AS buyuklukMin
				      ,ROUND(AVG(h.buyukluk), 2)  AS buyuklukOrt
				      ,ROUND(MAX(h.buyukluk), 2)  AS buyuklukMax
				      ,ROUND(MAX(h.hissedilen), 1) AS hissedilenMax
				FROM (
				    SELECT buyukluk, hissedilen
				          ,CASE WHEN CAST(mesafe * 5 / @yaricap AS int) > 4 THEN 4
				                ELSE CAST(mesafe * 5 / @yaricap AS int) END AS band
				    FROM #d
				    WHERE buyukluk IS NOT NULL
				) h
				GROUP BY h.band
				ORDER BY h.band
				FOR JSON PATH
			), N'[]')) AS mesafeAnalizi

			/* ========== 6) POPÜLİST: DEPREMLER GÜNÜN HANGİ SAATİNDE OLUYOR? ========== */
			,JSON_QUERY(ISNULL((
				SELECT s.saat
				      ,RIGHT('0' + CAST(s.saat AS varchar(2)), 2) + ':00' AS saatEtiket
				      ,CASE WHEN s.saat >= 6 AND s.saat < 18 THEN N'Gündüz' ELSE N'Gece' END AS donem
				      ,ISNULL(h.depremSayisi, 0) AS depremSayisi
				      ,h.buyuklukOrt
				      ,h.buyuklukMax
				FROM (VALUES
				     (0),(1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11)
				    ,(12),(13),(14),(15),(16),(17),(18),(19),(20),(21),(22),(23)
				) s(saat)
				LEFT JOIN (
				    SELECT DATEPART(HOUR, zaman) AS saat
				          ,COUNT(*) AS depremSayisi
				          ,ROUND(AVG(buyukluk), 2) AS buyuklukOrt
				          ,ROUND(MAX(buyukluk), 2) AS buyuklukMax
				    FROM #d
				    WHERE NOT (zaman > '0001-01-01' AND zaman < '0001-01-01 00:00:01')
				    GROUP BY DATEPART(HOUR, zaman)
				) h ON h.saat = s.saat
				ORDER BY s.saat
				FOR JSON PATH
			), N'[]')) AS saatlikDagilim

		FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
	) AS jsonResult;

	DROP TABLE #d;
END
GO

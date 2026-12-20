create or ALTER PROCEDURE [dbo].[depremRaporProcedure]
/*
-- Örnek:
EXEC depremRaporProcedure
     @enlem  = '40.8670004820813'
    ,@boylam = '34.566999340605314'
    ,@yaricap = 50                -- km
    ,@baslangic = NULL            -- M.Ö. 550 için '0001-01-01 00:00:00.9450'
    ,@son = NULL
    ,@minBuyukluk = NULL
    ,@topN = 15
    ,@azalim = 2.4                -- uzaklıkla azalma katsayısı (büyüklüğü hissedilene çevirir)

Dönen raporlar (sırayla):
 1) KPI özet (+ konumda hissedilen)
 2) Derinlik dağılımı (sığ / orta / derin / çok derin)
 3) Büyüklük dağılımı (+ şiddet, tahmini etki)
 4) Mesafe halkaları
 5) En büyük N deprem (+ konum hissedilen, şiddet, tahmini etki)
 6) İl / bölge bazında

Konum hissedilen = M - @azalim * LOG10(R/10),  R = SQRT(mesafe^2 + derinlik^2), R<=10 km ise M aynen.
Örnek: M5.5, 28 km, 20 km derinlik -> R=34.4 -> ~4.2
*/
     @enlem        varchar(50) = '40.8670004820813'
    ,@boylam       varchar(50) = '34.566999340605314'
    ,@yaricap      float = 50
    ,@baslangic    datetime2(4)  = NULL
    ,@son          datetime2(4)  = NULL
    ,@minBuyukluk  float = NULL
    ,@topN         int   = 15
    ,@azalim       float = 2.4
AS
BEGIN
	SET NOCOUNT ON;

	SET @enlem  = REPLACE(@enlem,  ',', '.');
	SET @boylam = REPLACE(@boylam, ',', '.');

	DECLARE @lat float = TRY_CONVERT(float, @enlem)
	       ,@lon float = TRY_CONVERT(float, @boylam);

	IF @lat IS NULL OR @lon IS NULL
	BEGIN
		RAISERROR('Enlem/boylam sayısal olmalı (nokta ile).', 16, 1);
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
	FROM depremler t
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
		SELECT 'Bu koordinat / yarıçap / tarih aralığında deprem kaydı yok.' AS Mesaj;
		DROP TABLE #d;
		RETURN;
	END

	DECLARE @sonZaman datetime2(4) = (SELECT MAX(zaman) FROM #d);

	-- 0001 yılından geriye DATEADD taşma verir
	DECLARE @birYilOnce datetime2(4) =
		CASE WHEN @sonZaman >= '0002-01-01' THEN DATEADD(DAY, -365, @sonZaman) ELSE @sonZaman END;

	/* ========== 1) KPI ÖZET ========== */
	SELECT k.*
	      ,s.Siddet + ' - ' + s.Aciklama AS [Konumda Hissedilen Şiddet]
	FROM (
	    SELECT
	         COUNT(*)                                             AS [Toplam Deprem]
	        ,dbo.depremZamanFn(MIN(zaman))                        AS [İlk Deprem]
	        ,dbo.depremZamanFn(MAX(zaman))                        AS [Son Deprem]
	        ,ROUND(AVG(buyukluk), 2)                              AS [Büyüklük (Ort.)]
	        ,MAX(buyukluk)                                        AS [Büyüklük (Max)]
	        ,ROUND(AVG(derinlik), 1)                              AS [Derinlik (Ort.)]
	        ,ROUND(AVG(mesafe), 1)                                AS [Mesafe (Ort.)]
	        ,MAX(hissedilen)                                      AS [Konum Hissedilen (Max)]
	        ,ROUND(MIN(mesafe), 1)                                AS [En Yakın Deprem (km)]
	        ,SUM(CASE WHEN buyukluk >= 4 THEN 1 ELSE 0 END)       AS [M>=4 Sayısı]
	        ,SUM(CASE WHEN buyukluk >= 5 THEN 1 ELSE 0 END)       AS [M>=5 Sayısı]
	        ,SUM(CASE WHEN zaman >= @birYilOnce THEN 1 ELSE 0 END) AS [Son 365 Gün]
	        ,CAST(COUNT(*) / NULLIF(MAX(ondalikYil) - MIN(ondalikYil), 0) AS decimal(12,1)) AS [Yıllık Ortalama]
	        ,(SELECT TOP 1 CONCAT(LEFT(dbo.depremZamanFn(zaman), 16), ' - ', RTRIM(lokasyon), ' (M', buyukluk, ')')
	          FROM #d ORDER BY buyukluk DESC, zaman DESC)         AS [En Büyük Deprem]
	    FROM #d
	) k
	CROSS APPLY dbo.depremSiddetFn(k.[Konum Hissedilen (Max)]) s;

	/* ========== 2) DERİNLİK DAĞILIMI ========== */
	SELECT ISNULL(k.aralik, N'9 - Belirsiz')                          AS [Derinlik Aralığı]
	      ,ISNULL(k.sinif,  N'Derinlik bilgisi yok')                  AS [Sınıf]
	      ,COUNT(*)                                                   AS [Deprem Sayısı]
	      ,ROUND(AVG(d.buyukluk), 2)                                  AS [Büyüklük (Ort.)]
	      ,MAX(d.buyukluk)                                            AS [Büyüklük (Max)]
	      ,MAX(d.hissedilen)                                          AS [Konum Hissedilen (Max)]
	      ,CAST(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER () AS decimal(5,2)) AS [Yüzde %]
	FROM #d d
	LEFT JOIN (VALUES
	     (N'1 - 0 - 10 km',    0.0,  10.0, N'Çok Sığ (yüzeyde daha şiddetli hissedilir)')
	    ,(N'2 - 10 - 30 km',  10.0,  30.0, N'Sığ (kabuk içi, en yaygın)')
	    ,(N'3 - 30 - 70 km',  30.0,  70.0, N'Orta Derinlikte')
	    ,(N'4 - 70 km ve +',  70.0, 999.0, N'Derin (geniş alanda hissedilir)')
	) k(aralik, alt, ust, sinif)
	  ON d.derinlik >= k.alt AND d.derinlik < k.ust
	GROUP BY ISNULL(k.aralik, N'9 - Belirsiz'), ISNULL(k.sinif, N'Derinlik bilgisi yok')
	ORDER BY 1;

	/* ========== 3) BÜYÜKLÜK DAĞILIMI ========== */
	SELECT ISNULL(k.aralik, '99 - Belirsiz')                      AS [Büyüklük Aralığı]
	      ,ISNULL(k.siddet, '-')                                  AS [Şiddet]
	      ,ISNULL(k.etki,   'Büyüklük belirsiz')                  AS [Tahmini Etki]
	      ,COUNT(*)                                               AS [Deprem Sayısı]
	      ,CAST(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER () AS decimal(5,2)) AS [Yüzde %]
	FROM #d d
	LEFT JOIN (VALUES
	     ('1 - 0.0 - 1.9',    0.0, 2.0, 'I',      'Hemen hemen hiç hissedilmez')
	    ,('2 - 2.0 - 2.9',    2.0, 3.0, 'I',      'Hemen hemen hiç hissedilmez')
	    ,('3 - 3.0 - 3.9',    3.0, 4.0, 'II-III', 'Üst katlarda hissedilir; duran araçlar hafif sallanır')
	    ,('4 - 4.0 - 4.9',    4.0, 5.0, 'IV-V',   'Binadaki herkes hisseder; eşyalar titrer, gece uyandırır; bazı tabak/pencere kırılabilir')
	    ,('5 - 5.0 - 5.9',    5.0, 6.0, 'VI-VII', 'Herkes hisseder, korku verir; sıva dökülür; zayıf yapılarda hasar')
	    ,('6 - 6.0 ve üzeri', 6.0, 99.0,'VIII+',  'Normal yapılarda orta, zayıf yapılarda büyük hasar; yıkılmalar olabilir')
	) k(aralik, alt, ust, siddet, etki)
	  ON d.buyukluk >= k.alt AND d.buyukluk < k.ust
	GROUP BY ISNULL(k.aralik, '99 - Belirsiz'), ISNULL(k.siddet, '-'), ISNULL(k.etki, 'Büyüklük belirsiz')
	ORDER BY 1;

	/* ========== 4) MESAFE HALKALARI ========== */
	SELECT CONCAT(CAST(h.band * @yaricap / 5 AS decimal(10,1)), ' - ',
	              CAST((h.band + 1) * @yaricap / 5 AS decimal(10,1)), ' km') AS [Mesafe Aralığı]
	      ,COUNT(*)                                         AS [Deprem Sayısı]
	      ,ROUND(AVG(h.buyukluk), 2)                        AS [Büyüklük (Ort.)]
	      ,MAX(h.buyukluk)                                  AS [Büyüklük (Max)]
	      ,MAX(h.hissedilen)                                AS [Konum Hissedilen (Max)]
	      ,CAST(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER () AS decimal(5,2)) AS [Yüzde %]
	FROM (
	    SELECT buyukluk, hissedilen
	          ,CASE WHEN CAST(mesafe * 5 / @yaricap AS int) > 4 THEN 4
	                ELSE CAST(mesafe * 5 / @yaricap AS int) END AS band
	    FROM #d
	) h
	GROUP BY h.band
	ORDER BY h.band;

	/* ========== 5) EN BÜYÜK N DEPREM ========== */
	SELECT TOP (@topN)
	       dbo.depremZamanFn(d.zaman) AS [Zaman]
	      ,RTRIM(d.lokasyon)        AS [Lokasyon]
	      ,d.buyukluk               AS [Büyüklük]
	      ,d.derinlik               AS [Derinlik (km)]
	      ,ROUND(d.mesafe, 1)       AS [Mesafe (km)]
	      ,d.hissedilen             AS [Konum Hissedilen]
	      ,sh.Siddet + ' - ' + sh.Aciklama AS [Konumda Hissedilen Şiddet]
	      ,sm.Siddet + ' - ' + sm.Aciklama AS [Tahmini Etki (Büyüklüğe göre)]
	      ,d.enlem                  AS [Enlem]
	      ,d.boylam                 AS [Boylam]
	FROM #d d
	CROSS APPLY dbo.depremSiddetFn(d.hissedilen) sh
	CROSS APPLY dbo.depremSiddetFn(d.buyukluk)   sm
	ORDER BY d.buyukluk DESC, d.zaman DESC;

	/* ========== 6) İL / BÖLGE BAZINDA ========== */
	SELECT TOP (@topN)
	       b.bolge                          AS [İl / Bölge]
	      ,COUNT(*)                         AS [Deprem Sayısı]
	      ,ROUND(AVG(d.buyukluk), 2)        AS [Büyüklük (Ort.)]
	      ,MAX(d.buyukluk)                  AS [Büyüklük (Max)]
	      ,ROUND(AVG(d.mesafe), 1)          AS [Mesafe (Ort.)]
	      ,MAX(d.hissedilen)                AS [Konum Hissedilen (Max)]
	      ,dbo.depremZamanFn(MAX(d.zaman))  AS [Son Deprem]
	FROM #d d
	CROSS APPLY (SELECT CASE WHEN d.lokasyon LIKE '%Kaynak:%' THEN N'Tarihsel kayıt (bölge yok)'
	                         WHEN CHARINDEX('(', d.lokasyon) > 0
	                          AND CHARINDEX(')', d.lokasyon) > CHARINDEX('(', d.lokasyon)
	                         THEN SUBSTRING(d.lokasyon, CHARINDEX('(', d.lokasyon) + 1,
	                                        CHARINDEX(')', d.lokasyon) - CHARINDEX('(', d.lokasyon) - 1)
	                         ELSE RTRIM(d.lokasyon) END AS bolge) b
	GROUP BY b.bolge
	ORDER BY COUNT(*) DESC;

	DROP TABLE #d;
END
GO

-- Tabloya kolon eklemeden önerilen indeks (tarih aralığı + kapsayan kolonlar)
CREATE NONCLUSTERED INDEX IX_depremler_zaman
ON dbo.depremler (zaman)
INCLUDE (enlem, boylam, buyukluk, derinlik, lokasyon)
WITH (FILLFACTOR = 90);

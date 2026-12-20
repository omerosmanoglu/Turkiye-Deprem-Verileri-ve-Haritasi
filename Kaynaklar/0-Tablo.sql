CREATE TABLE [dbo].[depremler](
	[zaman] [datetime] NULL,
	[lokasyon] [varchar](250) NULL,
	[enlem] [varchar](50) NULL,
	[boylam] [varchar](50) NULL,
	[buyukluk] [float] NULL,
	[derinlik] [varchar](50) NULL,
	[deprem_no] [varchar](6) NULL,
	[olus_kodu] [varchar](14) NULL,
	[md] [float] NULL,
	[ml] [float] NULL,
	[mw] [float] NULL,
	[ms] [float] NULL,
	[mb] [float] NULL,
	[tip] [varchar](10) NULL
) ON [PRIMARY]
GO

ALTER TABLE dbo.depremler ADD
    siddet TINYINT NULL,
    siddet_olcegi VARCHAR(10) NULL,
    buyukluk_kaynagi VARCHAR(20) NULL;
GO


ALTER TABLE dbo.depremler
ALTER COLUMN zaman DATETIME2(4) NOT NULL;
GO
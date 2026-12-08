USE [master];
GO

-- Kullanıcının master veritabanında olduğundan emin ol
IF DATABASE_PRINCIPAL_ID(N'depremsql') IS NULL
BEGIN
    CREATE USER [depremsql] FOR LOGIN [depremsql];
END
GO

-- OLE Automation prosedürlerinin çalıştırma izinleri
GRANT EXECUTE ON [sys].[sp_OACreate] TO [depremsql];
GRANT EXECUTE ON [sys].[sp_OAMethod] TO [depremsql];
GRANT EXECUTE ON [sys].[sp_OAGetProperty] TO [depremsql];
GRANT EXECUTE ON [sys].[sp_OAGetErrorInfo] TO [depremsql];
GRANT EXECUTE ON [sys].[sp_OADestroy] TO [depremsql];
GO

-- Yetki kontrolü
SELECT
    HAS_PERMS_BY_NAME('sys.sp_OACreate', 'OBJECT', 'EXECUTE')
        AS sp_OACreate_Execute,
    HAS_PERMS_BY_NAME('sys.sp_OAMethod', 'OBJECT', 'EXECUTE')
        AS sp_OAMethod_Execute,
    HAS_PERMS_BY_NAME('sys.sp_OAGetProperty', 'OBJECT', 'EXECUTE')
        AS sp_OAGetProperty_Execute;
GO

-- OLE Automation açık mı?
EXEC sp_configure 'Ole Automation Procedures';
GO

/*
--Genel'e açacaksan db_owner verme

USE [depremler];
GO

-- db_owner üyeliğini kaldır
IF IS_ROLEMEMBER('db_owner', 'depremsql') = 1
BEGIN
    ALTER ROLE [db_owner] DROP MEMBER [depremsql];
END
GO

-- Tablo okuma
GRANT SELECT ON dbo.depremler TO [depremsql];
GO

-- Prosedürler
GRANT EXECUTE ON dbo.depremVerisiniCek TO [depremsql];
GRANT EXECUTE ON dbo.depremRaporProcedure TO [depremsql];
GRANT EXECUTE ON dbo.depremHaritasiHazirla TO [depremsql];
GO
*/
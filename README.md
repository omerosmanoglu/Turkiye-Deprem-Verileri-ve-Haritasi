# Deprem Araştırma Haritası

**Kandilli 1900 yılından 8 Aralık 2026 tarihine kadar uzanan yaklaşık 583.000
deprem kaydını harita üzerinde incelemek, filtrelemek, raporlamak ve
zaman animasyonuyla görüntülemek için geliştirilmiş deprem araştırma
uygulaması.

M.Ö. 2100 – 31.12.1899 arası 2561 deprem 3 farklı kaynaktan veritabanına dahil edilmiştir.
**

Uygulama; konum, yarıçap, tarih aralığı, deprem büyüklüğü ve derinlik
kriterlerine göre sorgulama yapmayı sağlar. Depremler tek tek noktalar,
kümeler veya ısı haritası olarak görüntülenebilir. Fay hatları katmanı
ve zaman animasyonu ile geçmiş deprem hareketliliği coğrafi ve zamansal
olarak incelenebilir.

> **Önemli:** Bu proje bir deprem tahmin sistemi değildir. Geçmiş deprem
> kayıtlarını araştırmak, görüntülemek ve analiz etmek amacıyla
> hazırlanmıştır. Verilerden bilimsel veya mühendislik sonuçları
> çıkarmak uzmanlık gerektirir.

## Canlı uygulama ve tanıtım

-   **Canlı uygulama:** https://deprem.osmanoglu.net.tr
-   **YouTube tanıtım videosu:**
    https://www.youtube.com/watch?v=5OirbArZhwM
-   **Destek:** https://osmanoglu.net.tr/destek

## Ekran görüntüleri

### Deprem verisinin kapsadığı coğrafi alan

![Deprem verisinin kapsadığı coğrafi
alan](resim/DepremVerisiBolgesi.jpg)

### Uygulama haritası örneği

![Deprem haritası örneği](resim/OrnekHarita.jpg)

## Öne çıkan özellikler

### Konum bazlı deprem sorgulama

-   Harita üzerinde istenen konumu seçerek sorgulama yapabilme.
-   Adres veya koordinat üzerinden konum belirleyebilme.
-   1 km ile 1.000 km arasında yarıçap tanımlayabilme.
-   Seçilen konumun çevresindeki geçmiş depremleri listeleyebilme.

### Tarihsel deprem verileri

-   17 Nisan 1900 -- 8 Aralık 2026 dönemini kapsayan yaklaşık 583.000     deprem kaydı. (Uygulama üzerinden yeni depremleri çekebilirsiniz.)
-   Başlangıç ve bitiş tarihine göre filtreleme.
-   Bir günlük dönemden 100+ yıllık dönemlere kadar farklı zaman    aralıklarını inceleyebilme.
-   Büyük depremler öncesindeki dönemleri geriye dönük araştırabilme.

### Deprem filtreleri

-   Minimum ve maksimum büyüklük.
-   Minimum ve maksimum derinlik.
-   Başlangıç ve bitiş tarihi.
-   Konum ve yarıçap.

### Harita gösterimleri

-   Deprem noktalarını tek tek görüntüleme.
-   Yakın depremleri kümelenmiş olarak bölgesel gösterme.
-   Isı haritası.
-   Fay hatları katmanı.
-   Farklı harita altlıkları.
-   Deprem büyüklüğüne göre renk gösterimi.

### Zaman animasyonu

Belirlenen filtrelere uyan depremler meydana geliş sırasına göre
animasyonla izlenebilir. Zaman çizelgesi elle ileri veya geri alınabilir
ya da otomatik oynatılabilir.

Örneğin 6 Şubat 2023 depremlerinden önceki yıllarda ve seçilen yarıçap içerisindeki depremler görüntülenerek geçmiş
hareketlilik incelenebilir.

### Konuma özel raporlama

Seçilen konum ve filtrelere göre rapor oluşturulabilir. Uygulama
raporlarında toplam deprem sayısı, tarih aralığı, ortalama büyüklük, en
büyük depremler ve yıllara göre dağılım gibi bilgiler sunulur.

### Kandilli verileriyle güncelleme

Yerel kurulumda uygulama üzerinden Kandilli Rasathanesi'nden yeni deprem
kayıtları çekilerek veritabanı güncellenebilir. Böylece tarihsel arşiv
yeni kayıtlarla güncel tutulabilir.

## Veri ve kaynaklar

-   Deprem kayıtları ve fay haritası verileri Kandilli Rasathanesi
    kaynaklıdır.
-   Arşiv, 17.04.1900 -- 08.12.2026 tarih aralığını kapsar.
-   Hazır çekilmiş deprem kayıt sayısı yaklaşık 583.000'den fazladır.
-   `Kaynaklar` klasöründe veritabanı tabloları, indeksler, veri
    dosyaları ve SQL cümleleri bulunur.

`Kaynaklar` klasöründeki dosyalar genel olarak şu amaçlarla
düzenlenmiştir:

  ------------------------------------------------------------------------------
  Dosya / sıra                               Açıklama
  ------------------------------------------ -----------------------------------
  `0-Tablo.sql`                              Deprem veritabanı tablosunun
                                             oluşturulması

  `1-Tablo Index.sql`                        Tablo indekslerinin oluşturulması

  `2-Tablo Datas...7z`                       1900-04-17 ile 2026-12-04
                                             arasındaki tarihsel hazır depremler tablo verisi
                                             arşivi

  `3-Deprem Verisi Çek (Kandilliden).sql`    Güncel olarak Kandilli'den deprem verisi çekme
                                             işlemleri

  `4-Deprem Verisi Çek (Txtden).sql`         Metin dosyasından deprem verisi
                                             aktarma işlemleri için procedur

  `5-Mesafe Hesaplama Fonksiyonu.sql`        Coğrafi mesafe hesaplama fonksiyonu

  `6-Deprem Rapor Procedure.sql`             Deprem raporu (analiz) için saklı yordam

  `7-Deprem Haritası (KML) Hazırla.sql`      KML haritası hazırlama işlemleri... Uygulamada yok eklenecek

  `8-Yetki ...sql`                           Veri çekme işlemleri için SQL
                                             kullanıcı yetkileri (Eğer sunucunuzdan yayınlayacaksınız güvenlik için)

  `Deprem Data Kandilli 126 Yıllık Txt.7z`   1900-04-17 ve 2026-09-30 arasındaki ham deprem verileri kandilliden çekilen.

  ------------------------------------------------------------------------------

Dosya adları Windows ortamında Türkçe karakter kodlamasına bağlı olarak
farklı görünebilir. İşlem yaparken depodaki gerçek dosya adlarını esas
alın.

## Teknik altyapı

-   **Web uygulaması:** ASP.NET 4.8
-   **Programlama dili:** C# 5.0
-   **Veritabanı:** Microsoft SQL Server
-   **Önerilen SQL Server sürümü:** SQL Server 2019 veya üzeri (2022 tavsiye ederim)
-   **Sunucu işletim sistemi:** Windows
-   **Web sunucusu:** IIS

Geliştirme sürecinde yapay zekâ destekli kodlama araçlarından da
yararlanılmıştır.

## Proje dizin yapısı

``` text
Deprem Verileri/
│
├── App_Code/
│   └── DepremData.cs
│
├── Kaynaklar/
│   ├── 0-Tablo.sql
│   ├── 1-Tablo Index.sql
│   ├── 2-Tablo Datası (...).7z
│   ├── 3-Deprem Verisi Çek (Kandilliden).sql
│   ├── 4-Deprem Verisi Çek (Txtden).sql
│   ├── 5-Mesafe Hesaplama Fonksiyonu.sql
│   ├── 6-Deprem Rapor Procedure.sql
│   ├── 7-Deprem Haritası (KML) Hazırla.sql
│   ├── 8-Yetki (...).sql
│   └── Deprem Data Kandilli 126 Yıllık Txt.7z
│
├── animasyon.css
├── animasyon.js
├── deprem-harita.css
├── deprem-harita.js
├── DepremData.ashx
├── fayHarita.xml
├── index.html
└── web.config.ornek
```

## Yerel kurulum

Uygulamayı kendi Windows bilgisayarınızda veya sunucunuzda çalıştırmak
için Windows, IIS ve Microsoft SQL Server gereklidir.

### 1. Depoyu indirin

GitHub deposunu bilgisayarınıza klonlayın veya ZIP olarak indirin.

### 2. SQL Server veritabanını hazırlayın

`Kaynaklar` klasöründeki SQL dosyalarını inceleyerek veritabanını
hazırlayın.

Genel kurulum sırası:

1.  `0-Tablo.sql` ile tabloyu oluşturun.
2.  `1-Tablo Index.sql` ile indeksleri oluşturun.
3.  Tarihsel veri arşivini kullanarak deprem kayıtlarını veritabanına
    aktarın.
4.  Gerekli fonksiyon ve saklı yordamları ilgili SQL dosyalarından
    oluşturun.
5.  Kandilli'den veri çekme işlemi için gerekli SQL yetkilerini
    tanımlayın.

SQL dosyalarını çalıştırmadan önce içeriklerini ve hedef veritabanını
kontrol edin. Arşiv dosyalarının içe aktarım yöntemi, dosya içeriğine
göre uygulanmalıdır.

### 3. IIS ayarlarını yapın

Projeyi IIS üzerinde bir web uygulaması olarak tanımlayın. Uygulamanın
ASP.NET 4.8 çalışma ortamının bulunduğundan emin olun.

### 4. Web yapılandırmasını düzenleyin

`web.config.ornek` dosyasını örnek yapılandırma olarak kullanın. Kendi
ortamınıza uygun bağlantı ve uygulama ayarlarını düzenleyerek IIS
uygulamasında `web.config` yapılandırmasını oluşturun.

Veritabanı bağlantısı ve Kandilli'den veri çekme işlemlerinde gereken
kullanıcı bilgilerini kendi ortamınıza göre tanımlayın. Gizli
bilgilerinizi GitHub deposuna eklemeyin.

### 5. Uygulamayı çalıştırın

IIS üzerinden uygulamayı başlattıktan sonra `index.html` sayfasını
açarak haritayı kullanabilirsiniz.

> Kurulum ayrıntıları ve yapılandırma değerleri kullanılan SQL Server,
> IIS ve yerel ortama göre değişebilir. SQL betiklerini çalıştırmadan
> önce incelemeniz önerilir.

## İnternet sürümü ve yerel kurulum farkı

Canlı internet sürümünde sunucu kaynaklarını korumak amacıyla bir
sorguda gösterilen deprem kayıtları sınırlandırılmıştır. Yerel kurulumda
bu sınır, uygulamanın yapılandırmasına göre değiştirilebilir veya
kaldırılabilirsiniz.

Bu nedenle geniş tarih aralıkları ve yüksek kayıt sayılı toplu araştırmalar
için yerel kurulum yapınız.

## Katkıda bulunma

Projeye yeni özellik, hata düzeltmesi, raporlama aracı veya veri analizi
katkısı sunmak isteyen geliştiricilerin katkılarını memnuniyetle
karşılıyorum.

Katkı önermek için GitHub üzerinden Issue açabilir veya Pull Request
gönderebilirsiniz.

Özellikle aşağıdaki geliştirmeler planlanmaktadır:

-   Haritada seçilen noktaları KML olarak dışarı aktarma.
-   Kullanıcı yer işaretlerini kaydetme.
-   Harita üzerinde iki nokta arasındaki mesafeyi ölçme.
-   Yeni raporlama ve analiz araçları.

## Lisans ve kullanım

Uygulama ve paylaşılan veri kaynakları ücretsiz ve süresiz olarak
sunulmaktadır.

Bu depoda yer alan dosyaların kullanım, çoğaltma ve yeniden dağıtım
koşulları için depoya eklenecek lisans dosyasını esas alın. Henüz bir
`LICENSE` dosyası eklenmemişse, açık kaynak lisansı verilmiş olduğu
varsayılmamalıdır.

Veri kaynaklarının kendi kullanım koşulları ayrıca geçerlidir.

## Bilimsel kullanım uyarısı

Bu uygulama geçmiş deprem verilerini görselleştirme, sorgulama ve analiz
etme amacı taşır. Deprem tahmini yapmaz ve tek başına yapı güvenliği,
deprem riski veya gelecekteki sismik hareketlilik hakkında kesin sonuç
vermez.

Harita ve raporların bilimsel, mühendislik veya afet yönetimi amaçlı
değerlendirilmesi ilgili uzmanların sorumluluğundadır.


# DEPREM VERİ KAYNAKLARI VE KATALOG BİLGİLERİ

## Veri-1: Kandilli Rasathanesi Deprem Kataloğu

- **Kaynak:** [Boğaziçi Üniversitesi Kandilli Rasathanesi – Deprem Veri Arşivi](http://www.koeri.boun.edu.tr/sismo/zeqdb/)
- **Veri Aralığı:** 17.04.1900 – 04.12.2026
- **Kayıt Sayısı:** 568.563 deprem kaydı
- **Veri Formatı:** SQL

**Güncel Veri Takibi:** Mevcut veri setinin bitiş tarihinden sonraki depremlerin, SQL Stored Procedure aracılığıyla web üzerinden otomatik veya manuel olarak çekilmesi ve veri tabanına aktarılması mümkündür.

## Veri-2: Türkiye ve Çevresinin Depremsel Kataloğu (1981)

- **Kaynak:** Türkiye ve Çevresinin Depremsel Kataloğu (1981) – Deprem.gov.tr
- **Veri Aralığı:** M.Ö. 2100 – 31.12.1899
- **Kayıt Sayısı:** 996 deprem kaydı
- **Kaynak Dosya:** Türkiye ve Çevresinin Depremsel Kataloğu (Deprem.gov.tr, 1981).pdf

**Veri İşleme Yöntemi:** Büyüklük değeri doğrudan belirtilen depremlerde katalogdaki değerler esas alınmıştır. Büyüklük değeri bulunmayan, ancak MSK şiddet ölçeğiyle tanımlanan depremler için tahmini Moment Büyüklüğü (Mw) değerleri hesaplanmıştır.

## Veri-3: AHEAD Tarihsel Deprem Veritabanı

- **Kaynak:** [AHEAD – Archive of Historical Earthquake Data](https://www.emidius.eu/AHEAD/)
- **Sorgulama Aracı:** [AHEAD Query Builder](https://www.emidius.eu/AHEAD/services/query_builder/)
- **Veri Aralığı:** 1000 – 1899
- **Kayıt Sayısı:** 944 deprem kaydı

**Veri Erişim Adresi:**

https://www.emidius.eu/fdsnws/event/1/query?starttime=1000-01-01T00:00:00&endtime=1899-12-31T23:59:59&minlat=30.2887&maxlat=46.1782&minlon=18.3435&maxlon=48.5725&orderby=time-asc&limit=10000&format=text

Veriler, belirtilen tarih ve coğrafi koordinat aralığına göre AHEAD servisinden sorgulanarak elde edilmiştir.

## Veri-4: Aristotle University of Thessaloniki (AUTH) Tarihsel Deprem Kataloğu

- **Kaynak:** Aristotle University of Thessaloniki – Seismological Station
- **Veri Aralığı:** M.Ö. 550 – 1899
- **Kayıt Sayısı:** 621 deprem kaydı
- **Kaynak Dosya:** [seiscat.dat](https://seismo.auth.gr/wp-content/uploads/2023/03/seiscat.dat)

Veriler, AUTH tarafından yayımlanan tarihsel deprem kataloğundan alınmıştır.


	
## Diğer Veri Kaynakları: Bunlar database dahil edilmemiştir.
Veri-5: PAPAZACOS_KATALOG.txt
Veri-6: Tarihsel_katalog2013_Hüseyin_Soysal_Kazım_Ergin.xlsx
		- https://aperta.ulakbim.gov.tr/records/273768
Veri-7: Updated historical earthquake catalog of _zmir region (western An.pdf


---

## Önemli Not: Veri Tekrarları ve Katalog Birleştirme

Soysal, AHEAD ve AUTH (Seismo) kataloglarının kapsadığı tarih aralıkları kısmen birbiriyle örtüşmektedir.

Bu nedenle özellikle M.Ö. 2100 – 31.12.1899 tarihleri arasındaki veriler birleştirildiğinde aynı deprem olayının farklı kataloglarda birden fazla kayıtla temsil edilmesi mümkündür.

**Veri bütünlüğünün sağlanması için:**
- Depremler tarih, saat, koordinat ve büyüklük bilgilerine göre karşılaştırılmalıdır.
- Aynı olayı temsil eden kayıtlar tespit edilerek mükerrer kayıt kontrolü yapılmalıdır.
- Farklı kataloglardaki büyüklük ve şiddet değerleri korunmalı, kaynak bilgileri mutlaka kayıtla birlikte saklanmalıdır.
- Birden fazla katalogda bulunan aynı deprem için mümkünse tek bir ana olay kaydı oluşturulmalı, diğer katalog kayıtları bu olayla ilişkilendirilmelidir.

Böylece farklı kaynaklardan elde edilen tarihsel ve modern deprem verileri, tek bir bütünleşik deprem veri tabanında değerlendirilebilir.

------------------------------------------------------------------------

**Geliştirici:** Ömer Osmanoğlu\
**Proje:** Deprem Araştırma Haritası\
**Canlı uygulama:** https://deprem.osmanoglu.net.tr \
**Destek:** https://osmanoglu.net.tr/destek

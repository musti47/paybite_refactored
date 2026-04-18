## Orijinal Gereksinimler & Sorunlar

```
- Müşteri QR kod ile masaya girer
- Menüden sipariş verir
- Hesap ister
- Ödeme yapar (tam, bölünmüş, ürün bazlı)

Garson:
- Siparişleri yönetir
- Ödeme açar/kapatır
- Hesabı kapatır
- Masayı temizler
```

### Mevcut Sorunlar
1. Session yönetimi hatalı
2. Table, session ve payment state'leri karışmış
3. Sipariş bazen backend tarafından sessizce reddediliyor
4. Ödeme güvenliği eksik (kapalıyken bile ödeme yapılabiliyor)
5. QR güvenliği yok
6. Backend exception alınca crash oluyor
7. Frontend yanlış state gösteriyor

### Hedef Akış & Kurallar
* QR = masa kimliği (kalıcı), **Session** = müşteri oturumu (geçici)
* Session CLOSED ise işlem yapılamaz
* paymentEnabled false ise ödeme yapılamaz
* remainingAmount 0 ise hesap kapalıdır

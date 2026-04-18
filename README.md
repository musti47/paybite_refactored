# PayBite – Refactored v2

Bu sürüm derleme hatalarını giderir:

* **Prisma**: Yeni `PaymentMethod`, `PaymentStatus` enum'ları eklendi, import hataları çözüldü.
* **PrismaService yolu**: Guard / Interceptor içindeki import düzeltildi.
* **Prisma generate**: İlk çalıştırmadan önce `npx prisma generate` şart.
* **Frontend**: `useSessionSync` kancası eklendi, JSX derlenebilmesi için backend tsconfig'te `frontend` klasörü exclude edildi.
* **Bağımlılıklar**: React ve type paketleri sadece frontend'e özgü.

### Kurulum

```bash
# root
npm install
npx prisma generate
npm run start:dev

# frontend
cd frontend
npm install react react-dom
npm install --save-dev typescript @types/react @types/react-dom
```

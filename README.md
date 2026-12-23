# UGBB бизнес удирдлагын веб

Жижиг үйлчилгээний компанид зориулсан MVP монорепо.

## Технологи

- Next.js: админ интерфэйс
- NestJS: REST API
- PostgreSQL/Supabase: өгөгдлийн сан
- Vercel: Next.js deploy

## Ажиллуулах

```bash
npm install
npm run dev
```

- Веб: http://localhost:3000
- API: http://localhost:3001/api

## Нэвтрэлт ба админ

Project root дээрх `.env.local` файлд дараах тохиргоог хийнэ:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<server-only-service-role-key>
```

Legacy anon key ашиглаж байгаа бол `NEXT_PUBLIC_SUPABASE_ANON_KEY`-ээр тохируулж болно.
Service role key-г `NEXT_PUBLIC_` нэртэй хувьсагчид бүү хадгал; энэ key зөвхөн server-side API-д хэрэглэгдэнэ.

1. Supabase Dashboard → Authentication → Users хэсгээс `enkhjin.u1@gmail.com` хэрэглэгчийг эхлээд үүсгэнэ.
2. Supabase-ийн public sign-up тохиргоог унтраана. Бусад хэрэглэгчийг зөвхөн системийн админ вебээс бүртгэнэ.
3. `npx supabase link --project-ref <project-ref>`-ээр project холбоод remote migration-уудыг `npx supabase db push --remote`-ээр ажиллуулна. `--remote`-гүй бол CLI local stack руу холбогдоно.
4. Вебэд нэвтэрсний дараа `Админ` цэснээс хэрэглэгч, role, audit log болон алдааны мэдэгдлийг удирдана.
5. Эхний байгууллагыг үүсгэхдээ `Байгууллага` цэс эсвэл `/organizations` хуудас нээнэ. Бүртгүүлсэн хэрэглэгч байгууллагын эзэмшигч болж, дараа нь `Ажлууд` хэсгээс ажил бүртгэнэ.

Админы API хэрэглэгчийн email-г server талд дахин шалгадаг; интерфэйсийн цэсийг нуух нь дангаараа хамгаалалт биш.

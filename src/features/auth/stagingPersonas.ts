/**
 * The test people of the staging site. The accounts and their history come from scripts/demo/seed.mjs
 * (a test keeps the two lists equal).
 */
export const STAGING_PERSONAS = [
  { email: 'olena@demo.h8', name: 'Олена Коваль', about: 'Тренер, 3 клієнти' },
  { email: 'andrii@demo.h8', name: 'Андрій Мельник', about: 'Клієнт, план і пакет' },
  { email: 'iryna@demo.h8', name: 'Ірина Бондар', about: 'Клієнтка, пакет майже скінчився' },
  { email: 'sofia@demo.h8', name: 'Софія Литвин', about: 'Без тренера, 4 тижні історії' },
  { email: 'marko@demo.h8', name: 'Марко Ткач', about: 'Новий акаунт, порожній' },
  { email: 'taras@demo.h8', name: 'Тарас Шевчук', about: 'Порожній, хоче стати тренером' },
  { email: 'admin@demo.h8', name: 'Адмін h8', about: 'Адміністратор' },
] as const

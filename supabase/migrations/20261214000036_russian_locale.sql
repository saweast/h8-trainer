-- h8-trainer: Russian interface language.
-- * The app offers Russian only on devices whose languages include it; the chosen language is
--   synced to profiles.locale like the others.
-- * Announcements can target Russian-language users too.

alter table public.profiles drop constraint profiles_locale_check;
alter table public.profiles add constraint profiles_locale_check check (locale in ('uk', 'en', 'ru'));

alter table public.announcements drop constraint announcements_lang_check;
alter table public.announcements add constraint announcements_lang_check check (lang in ('uk', 'en', 'ru'));

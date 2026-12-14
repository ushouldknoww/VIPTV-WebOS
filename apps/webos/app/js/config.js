/* VIPTV configuration (optional).

   Synchronisation between devices: the Supabase project is normally entered on the TV
   (Settings › Synchronisation › Connect Supabase). Writing it here instead skips that step on
   every device installed from these files. Values from Project Settings › API Keys; use the
   public key (publishable or anon), never the secret one.
   VIPTV WebOS (this file) and VIPTV AndroidTV (app/src/main/assets/js/config.js). */
window.VIPTVConfig = {
  supabaseUrl: '', // e.g. 'https://abcd.supabase.co'
  supabaseKey: ''  // e.g. 'sb_publishable_…'
};

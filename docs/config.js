// Public config. These are NOT secrets: the client ID is public by design,
// and the file can only be read by Google accounts it is shared with.
window.ASTRO_CONFIG = {
  GOOGLE_CLIENT_ID: "214784031719-975pkko5u84g9id80227nr8kohivr5hm.apps.googleusercontent.com",
  DRIVE_DATA_FILE_ID: "1nh53vEOxZpUH5AYsoXq8-yCbvG3rplNh",
  // Private "How it's calculated" reference (queries + logic). Only readable by
  // accounts the file is shared with in Drive; the ID alone gives no access.
  METHOD_FILE_ID: "1hM6ZWJyzHkK9K-HcWs-VtfH8mCPA5UJ6",
  // Web app URL of the private "AI Astro dashboard" Google Apps Script (data service). When set,
  // sign-in asks only for name + email, and the script checks Drive sharing before sending data.
  // Empty = the older direct-Drive sign-in.
  DATA_API_URL: "https://script.google.com/macros/s/AKfycbx__X2IHK1m-F0eRjY6cySVfww-csgltwj0S6EZAAfAw3KQXMD6cpZ7fdKCGLC9gn0TMQ/exec",   // data service inside the "AI Astro jobs" script
};

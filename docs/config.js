// Public config. These are NOT secrets: the client ID is public by design,
// and the file can only be read by Google accounts it is shared with.
window.ASTRO_CONFIG = {
  GOOGLE_CLIENT_ID: "214784031719-975pkko5u84g9id80227nr8kohivr5hm.apps.googleusercontent.com",
  DRIVE_DATA_FILE_ID: "1nh53vEOxZpUH5AYsoXq8-yCbvG3rplNh",
  // Private "How it's calculated" reference (queries + logic). Only readable by
  // accounts the file is shared with in Drive; the ID alone gives no access.
  METHOD_FILE_ID: "1hM6ZWJyzHkK9K-HcWs-VtfH8mCPA5UJ6",
};

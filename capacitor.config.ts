const config = {
  appId: "com.avenzo.app",
  appName: "AVENZO", // Android now loads the current production app domain.
  webDir: "mobile-shell",
  server: {
    url: "https://avenzoapp.vercel.app",
    cleartext: false,
    androidScheme: "https",
    allowNavigation: ["avenzoapp.vercel.app"],
  },
  android: {
    backgroundColor: "#050607",
  },
};

export default config;

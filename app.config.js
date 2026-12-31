// "MidiBed" is a placeholder name (Rusty hasn't picked a real one yet).
// Display name / bundle id are cheap to change: this app is sideloaded only.
module.exports = {
  expo: {
    name: 'MidiBed',
    slug: 'midibed-app',
    scheme: 'midibed',
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'dark',
    backgroundColor: '#06120f',
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.rustyperez.midibed',
      buildNumber: process.env.BUILD_NUMBER || '1',
      // Without this iOS does not show other makers' plugins to MidiBed (see 'Plugin host' in ROADMAP.md). It has nothing
      // else to do with the old Inter-App Audio.
      entitlements: { 'inter-app-audio': true },
      infoPlist: {
        // Keeps the process (and its CoreMIDI scheduler) alive while AUM or a
        // synth app is in front. Works because the built-in synth's audio
        // engine keeps running (silent when muted) for the app's whole life.
        UIBackgroundModes: ['audio'],
        ITSAppUsesNonExemptEncryption: false,
        // Lets the Files app show MidiBed's folder, so recorded MIDI files can be picked up from there.
        UIFileSharingEnabled: true,
        // Network MIDI (the live link to a recording program) uses the local network. Since iOS 14 the app has to say so,
        // or the permission question may never be asked and the session cannot connect.
        NSLocalNetworkUsageDescription: 'MidiBed sends its MIDI to your computer over the local network, for recording.',
        NSBonjourServices: ['_apple-midi._udp'],
        LSSupportsOpeningDocumentsInPlace: true,
      },
    },
    web: {},
    plugins: [
      // The fonts are built into the app, so text never waits for them (src/theme.tsx has the names).
      [
        'expo-font',
        {
          fonts: [
            './assets/fonts/JosefinSans_700Bold.ttf',
            './assets/fonts/JosefinSans_600SemiBold.ttf',
            './assets/fonts/AtkinsonHyperlegible_400Regular.ttf',
            './assets/fonts/AtkinsonHyperlegible_700Bold.ttf',
          ],
        },
      ],
    ],
  },
};

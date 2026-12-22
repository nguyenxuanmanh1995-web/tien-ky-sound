import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'vn.tienky.sound',
  appName: 'Tiền Kỳ Sound',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;

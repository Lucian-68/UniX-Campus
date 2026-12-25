import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.zhixiaoyuan.stage3',
  appName: 'UniX',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#07090F',
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'disable',
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 500,
      backgroundColor: '#07090F',
      showSpinner: false,
    },
    LocalNotifications: {
      // Monochrome white U mark on transparent background, tinted cyan aurora in system shade.
      smallIcon: 'ic_stat_unix',
      iconColor: '#06B6D4',
    },
  },
};

export default config;

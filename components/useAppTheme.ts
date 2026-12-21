import Colors from '@/constants/Colors';
import { useColorScheme } from './useColorScheme';

export function useAppTheme() {
  const scheme = useColorScheme();
  return {
    scheme,
    isDark: scheme === 'dark',
    colors: Colors[scheme],
  };
}

import type { IconName } from './contract';
import { useTheme } from './ThemeProvider';

interface IconProps {
  name: IconName;
  className?: string;
}

/** Draws a semantic icon with the active theme's drawing and stroke; decorative, so hidden from screen readers. */
export function Icon({ name, className }: IconProps) {
  const theme = useTheme();
  const Drawing = theme.icons[name];
  return <Drawing aria-hidden="true" className={className} strokeWidth={theme.iconStrokeWidth} />;
}

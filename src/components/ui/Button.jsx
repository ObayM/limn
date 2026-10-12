import { Loader2 } from 'lucide-react';
import clsx from 'clsx';

const base =
  'tap-target-h group inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed';

const sizes = {
  sm: 'min-h-9 px-4 text-sm',
  md: 'min-h-12 px-6 text-base',
  lg: 'min-h-13 px-7 text-base',
};

const filled = 'text-white disabled:bg-neutral-100 disabled:text-neutral-400';
const quiet = 'disabled:opacity-50';

const variants = {
  primary: `bg-primary-500 hover:bg-primary-600 ${filled}`,
  success: `bg-success-500 hover:bg-success-600 ${filled}`,
  accent: `bg-accent-600 hover:bg-accent-700 ${filled}`,
  secondary: `bg-primary-50 text-primary-600 hover:bg-primary-100 ${quiet}`,
  neutral: `bg-neutral-100 text-neutral-800 hover:bg-neutral-200 ${quiet}`,
  outline: `border border-neutral-300 bg-card text-neutral-800 hover:border-primary-300 ${quiet}`,
  ghost: `text-neutral-500 hover:text-neutral-900 ${quiet}`,
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  as: Comp = 'button',
  fullWidth = false,
  isLoading = false,
  icon,
  className = '',
  disabled,
  ...props
}) {
  const isButton = Comp === 'button';

  return (
    <Comp
      className={clsx(base, sizes[size], variants[variant], fullWidth && 'w-full', className)}
      disabled={isButton ? disabled || isLoading : undefined}
      {...props}
    >
      {isLoading && <Loader2 className="w-5 h-5 animate-spin" />}
      {!isLoading && icon}
      {children}
    </Comp>
  );
}

import React from 'react';

interface FibreBackgroundProps {
  children?: React.ReactNode;
}

const streak = (
  top: string,
  left: string,
  width: string,
  height: string,
  color: string,
  delay: string,
  duration: string,
  reverse?: boolean,
  opacity: string,
) => (
  <div
    className="fixed pointer-events-none will-change-transform translate-z-0"
    style={{
      top,
      left,
      width,
      height,
      background: `linear-gradient(135deg, transparent 0%, ${color} 35%, ${color} 65%, transparent 100%)`,
      boxShadow: `0 0 20px ${color}, 0 0 60px ${color}`,
      opacity,
      filter: 'blur(1px)',
      animation: reverse ? 'fibre-move-reverse' : 'fibre-move',
      animationDuration: duration,
      animationDelay: delay,
      animationIterationCount: 'infinite',
      animationTimingFunction: 'linear',
    }}
  />
);

export default function FibreBackground({ children }: FibreBackgroundProps) {
  return (
    <div className="fixed inset-0 overflow-hidden">
      {/* All animated background layers sit behind content and never block pointer events */}
      <div className="fixed inset-0 -z-10 pointer-events-none">
        {/* Canvas: dark by default, clean light when html.light */}
        <div className="fixed inset-0 bg-[var(--slate-canvas)] transition-colors duration-300 pointer-events-none" />

        {/* Ambient radial glows */}
        <div
          className="fixed top-[-12%] left-[-12%] w-[45%] h-[45%] rounded-full blur-[140px] pointer-events-none"
          style={{
            background: 'rgba(0, 102, 255, 0.18)',
            animation: 'ambient-pulse 10s ease-in-out infinite',
          }}
        />
        <div
          className="fixed bottom-[-12%] right-[-12%] w-[45%] h-[45%] rounded-full blur-[140px] pointer-events-none"
          style={{
            background: 'rgba(0, 229, 143, 0.18)',
            animation: 'ambient-pulse 12s ease-in-out infinite',
            animationDelay: '-5s',
          }}
        />

        {/* Fibre-optic light streaks (diagonal / horizontal, GPU-accelerated) */}
        {streak('-12%', '-18%', '30%', '14%', '#38BDF8', '0s', '7s')}
        {streak('18%', '110%', '28%', '14%', '#00E58F', '1.5s', '8s', true)}
        {streak('45%', '-22%', '32%', '14%', '#0066FF', '3s', '6.5s')}
        {streak('72%', '105%', '30%', '14%', '#38BDF8', '4.5s', '9s', true)}
        {streak('10%', '60%', '34%', '14%', '#00E58F', '0.5s', '7.5s')}
        {streak('80%', '-15%', '28%', '14%', '#0066FF', '2.5s', '8.5s')}
        {streak('55%', '100%', '30%', '14%', '#38BDF8', '5s', '7s', true)}
        {streak('30%', '-10%', '26%', '14%', '#00E58F', '6s', '9.5s')}
        {streak('90%', '40%', '24%', '14%', '#0066FF', '1s', '6s', true)}

        {/* Horizontal accent streaks near center */}
        {streak('48%', '-25%', '36%', '10%', '#38BDF8', '2s', '10s')}
        {streak('52%', '105%', '34%', '10%', '#00E58F', '4s', '11s', true)}

        {/* Faint grid overlay */}
        <div
          className="fixed inset-0 pointer-events-none animate-grid-shift"
          style={{
            backgroundImage: `
              linear-gradient(rgba(56, 189, 248, 0.04) 1px, transparent 1px),
              linear-gradient(90deg, rgba(56, 189, 248, 0.04) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
            opacity: '0.5',
            mixBlendMode: 'screen',
          }}
        />
      </div>

      {/* Auth card and form content render above the background, fully interactive */}
      <div className="relative z-10">
        {children}
      </div>
    </div>
  );
}

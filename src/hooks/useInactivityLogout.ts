import { useEffect, useRef } from 'react';
import { INACTIVITY_TIMEOUT_MS, touchSessionActivity } from '../services/authService';

const ACTIVITY_EVENTS: (keyof WindowEventMap)[] = [
  'mousemove',
  'mousedown',
  'click',
  'scroll',
  'keydown',
  'keypress',
  'touchstart',
];

/**
 * Automatically logs out the user after 60 minutes (1 hour) of no
 * mouse movement, click, scroll, touch, or keypress activity.
 */
export function useInactivityLogout(
  isAuthenticated: boolean,
  onTimeoutLogout: (notice: string) => void
) {
  const timeoutRef = useRef<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastTouchWriteRef = useRef<number>(0);
  const onLogoutRef = useRef(onTimeoutLogout);

  useEffect(() => {
    onLogoutRef.current = onTimeoutLogout;
  }, [onTimeoutLogout]);

  useEffect(() => {
    if (!isAuthenticated) {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      return;
    }

    const scheduleLogoutTimer = () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = window.setTimeout(() => {
        onLogoutRef.current('Logged out due to 1 hour of inactivity');
      }, INACTIVITY_TIMEOUT_MS);
    };

    const handleUserActivity = () => {
      const now = Date.now();
      lastActivityAtRef.current = now;
      scheduleLogoutTimer();
      // Throttle localStorage writes to at most once every 5 seconds
      if (now - lastTouchWriteRef.current > 5000) {
        lastTouchWriteRef.current = now;
        touchSessionActivity();
      }
    };

    const now = Date.now();
    lastActivityAtRef.current = now;
    lastTouchWriteRef.current = now;
    scheduleLogoutTimer();
    touchSessionActivity();

    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, handleUserActivity, { passive: true });
    });

    const handleVisibilityCheck = () => {
      if (document.visibilityState === 'visible') {
        if (Date.now() - lastActivityAtRef.current >= INACTIVITY_TIMEOUT_MS) {
          onLogoutRef.current('Logged out due to 1 hour of inactivity');
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityCheck);

    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
      ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, handleUserActivity);
      });
      document.removeEventListener('visibilitychange', handleVisibilityCheck);
    };
  }, [isAuthenticated]);
}

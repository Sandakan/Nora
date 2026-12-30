import { Navigate } from '@tanstack/react-router';

export function HomeRedirect() {
  return <Navigate to="/main-player/home" replace />;
}

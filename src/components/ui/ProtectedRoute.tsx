import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types';

export function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16">
        <div className="gv-skeleton h-10 w-64" />
        <div className="gv-skeleton mt-6 h-64 w-full" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="gv-panel-elevated p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">Restricted Access</h1>
          <p className="mt-2 text-sm text-gv-muted">
            Your account role (<span className="font-mono text-white">{user.role}</span>) does not have permission to view
            this area.
          </p>
          <Link to="/" className="gv-btn-secondary mt-6">
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ProtectedRoute } from './components/ui/ProtectedRoute';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';

import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { GameDetailsPage } from './pages/GameDetailsPage';
import { GamePlayerPage } from './pages/GamePlayerPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ProfilePage } from './pages/ProfilePage';
import { LibraryPage } from './pages/LibraryPage';
import { DeveloperDashboardPage } from './pages/DeveloperDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AddGamePage } from './pages/AddGamePage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <div className="flex min-h-screen flex-col">
              <Navbar />
              <main className="flex-1">
                <Routes>
                  {/* 1. Home */}
                  <Route path="/" element={<HomePage />} />
                  {/* 2. Explore Games */}
                  <Route path="/explore" element={<ExplorePage />} />
                  {/* 3. Game Categories */}
                  <Route path="/categories" element={<CategoriesPage />} />
                  {/* 4. Game Details */}
                  <Route path="/games/:slug" element={<GameDetailsPage />} />
                  {/* 5. Game Player */}
                  <Route path="/play/:slug" element={<GamePlayerPage />} />
                  {/* 6. Downloads */}
                  <Route path="/downloads" element={<DownloadsPage />} />
                  {/* 7. Login */}
                  <Route path="/login" element={<LoginPage />} />
                  {/* 8. Register */}
                  <Route path="/register" element={<RegisterPage />} />
                  {/* 9. User Profile */}
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  {/* 10. My Library */}
                  <Route
                    path="/library"
                    element={
                      <ProtectedRoute>
                        <LibraryPage />
                      </ProtectedRoute>
                    }
                  />
                  {/* 11. Developer Dashboard */}
                  <Route
                    path="/developer"
                    element={
                      <ProtectedRoute roles={['DEVELOPER', 'ADMIN']}>
                        <DeveloperDashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  {/* 12. Admin Dashboard */}
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute roles={['ADMIN']}>
                        <AdminDashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  {/* 13. Add Game */}
                  <Route
                    path="/add-game"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'DEVELOPER']}>
                        <AddGamePage />
                      </ProtectedRoute>
                    }
                  />
                  {/* 14. About */}
                  <Route path="/about" element={<AboutPage />} />
                  {/* 15. Contact */}
                  <Route path="/contact" element={<ContactPage />} />
                  {/* 16. Privacy Policy */}
                  <Route path="/privacy" element={<PrivacyPage />} />
                  {/* 17. Terms and Conditions */}
                  <Route path="/terms" element={<TermsPage />} />
                  {/* 18. 404 Page */}
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </main>
              <Footer />
            </div>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
export default App;

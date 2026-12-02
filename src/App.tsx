import { Routes, Route, Navigate } from "react-router-dom";
import { HomePage } from "./pages/HomePage";
import { CombinationDetailPage } from "./pages/CombinationDetailPage";
import { GlazesPage } from "./pages/GlazesPage";
import { GlazeDetailPage } from "./pages/GlazeDetailPage";
import { GlazeCombinationsPage } from "./pages/GlazeCombinationsPage";
import { ExplorePage } from "./pages/ExplorePage";
import { LoginPage } from "./pages/LoginPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { NotFoundPage } from "./components/NotFoundPage";
import { SignupPage } from "./pages/SignupPage";
import { AdminPage } from "./pages/AdminPage";
import { SettingsPage } from "./pages/SettingsPage";
import { UploadCombinationPage } from "./pages/UploadCombinationPage";
import { UserProfilePage } from "./pages/UserProfilePage";
import { DiscoverPage } from "./pages/DiscoverPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { CollectionDetailPage } from "./pages/CollectionDetailPage";
import { PiecesPage } from "./pages/PiecesPage";
import { PieceDetailPage } from "./pages/PieceDetailPage";
import { UploadsPage } from "./pages/UploadsPage";
import { AppFrame } from "./components/Navigation";
import { ScrollManager } from "./components/ScrollManager";
import { AuthProvider } from "./contexts/AuthContext";
import "./App.css";

function App() {
  return (
    <AuthProvider>
      <ScrollManager />
      <AppFrame>
        <Routes>
          <Route path="/" element={<Navigate to="/glazes" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/upload" element={<UploadCombinationPage />} />
          <Route path="/user/:userId" element={<UserProfilePage />} />
          <Route path="/combinations" element={<HomePage />} />
          <Route path="/combination/:id" element={<CombinationDetailPage />} />
          <Route path="/glazes" element={<GlazesPage />} />
          <Route path="/glazes/shop" element={<ExplorePage />} />
          <Route
            path="/glaze/:id/combinations"
            element={<GlazeCombinationsPage />}
          />
          <Route path="/glaze/:id" element={<GlazeDetailPage />} />
          {/* Swipe flow lives at /discover/use — reached from a piece or
              collection, never from the nav. */}
          <Route path="/discover/use" element={<DiscoverPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/collections/:id" element={<CollectionDetailPage />} />
          <Route path="/pieces" element={<PiecesPage />} />
          <Route path="/pieces/:id" element={<PieceDetailPage />} />
          {/* /uploads is the server's static photo mount; a reload or deep
              link there would hit it, so the page lives under /my. */}
          <Route path="/my/uploads" element={<UploadsPage />} />
          <Route path="/my/results" element={<Navigate to="/my/uploads" replace />} />
          <Route path="/uploads" element={<Navigate to="/my/uploads" replace />} />
          {/* An unknown address says so instead of silently becoming the catalog. */}
          <Route path="*" element={<NotFoundPage title="Page not found" />} />
        </Routes>
      </AppFrame>
    </AuthProvider>
  );
}

export default App;

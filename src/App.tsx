import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { KID_PATHS } from './components/KidHome';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { Splash } from './pages/Splash';
import { SignIn } from './pages/SignIn';
import { CompanionConsole } from './pages/CompanionConsole';
import { AccessLocked } from './pages/AccessLocked';
import { LinkLost } from './pages/LinkLost';
import { useState } from 'react';
import { LocalServerPanel } from './components/LocalServerPanel';
import { connection } from './localConnection';
import { AndroidRegistration } from './native/AndroidRegistration';
import { LegalPage } from './pages/LegalPage';
import { SmsConsentPage } from './pages/SmsConsentPage';
import { OAuthCallback } from './pages/OAuthCallback';
import { LinkPc } from './pages/LinkPc';
import { pendingPc } from './api/linkPc';
import { dashboardRoutePaths } from './dashboardRoutes';
import { GuardiansConsentPrompt } from './components/GuardiansConsent';

/** A Windows PC asking to be linked. The request is kept before signing in leaves the page. */
function Link() {
  useState(pendingPc);
  const { status } = useAuth();
  return status === 'authenticated' ? <LinkPc /> : <Home />;
}

/** Home: Athena when signed in, otherwise the sign-in gate. */
function Home() {
  const { status } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'unreachable') return <LinkLost />;
  if (status === 'locked') return <AccessLocked />;
  if (status === 'authenticated') return <><CompanionConsole /><GuardiansConsentPrompt /></>;
  return <SignIn />;
}

export default function App() {
  const [setup, setSetup] = useState(connection.kind === 'blocked');
  return (
    <>
    {connection.kind !== 'blocked' &&
    <AuthProvider>
      <AndroidRegistration />
      <BrowserRouter>
        <Routes>
          {dashboardRoutePaths.map(path => <Route key={path} path={path} element={<Home />} />)}
          <Route path="/chat" element={<Home />} />
          {/* A kid's Companion pages (Base is "/"). Adults landing here get their dashboard. */}
          {KID_PATHS.map(path => <Route key={path} path={path} element={<Home />} />)}
          <Route path="/properties/*" element={<Home />} />
          <Route path="/work/:uuid" element={<Home />} />
          <Route path="/family/health/:uuid" element={<Home />} />
          <Route path="/family/people/:key" element={<Home />} />
          <Route path="/system/projects/:uuid" element={<Home />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/sms-consent" element={<SmsConsentPage />} />
          {/* Every Google consent returns here (one redirect URI for all of them). */}
          <Route path="/oauth/google/callback" element={<OAuthCallback />} />
          <Route path="/link" element={<Link />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    }
    {/*
      Only shown when the connection is BLOCKED. In that state the console
      never renders, so closing the setup panel would otherwise leave no way
      back into it. Everywhere else this lives in the console menu
      (⋯ → Local server) rather than floating over the chat.
    */}
    {connection.kind === 'blocked' && !setup && (
      <div className="fixed bottom-0 left-0 z-40 max-w-[75vw] rounded bg-black/90 px-2 text-[10px] text-emerald-200">
        <button onClick={() => setSetup(true)} className="underline">Local server setup</button>
        {connection.message && <span className="ml-2">{connection.message}</span>}
      </div>
    )}
    {setup && <LocalServerPanel onClose={() => setSetup(false)} />}
    </>
  );
}

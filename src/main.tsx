import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './ui/tokens.css';
const Home = lazy(() => import('./pages/Home'));
const Play = lazy(() => import('./pages/Play'));
const Battle = lazy(() => import('./pages/Battle'));
const Online = lazy(() => import('./pages/Online'));
const Create = lazy(() => import('./pages/Create'));
const Explore = lazy(() => import('./pages/Explore'));
const Character = lazy(() => import('./pages/Character'));
const Decks = lazy(() => import('./pages/Decks'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const CharLab = lazy(() => import('./pages/dev/CharLab'));
const NetBot = lazy(() => import('./pages/dev/NetBot'));
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><BrowserRouter><Suspense fallback={<div className="route-loading" />}>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/play" element={<Play />} />
      <Route path="/battle" element={<Battle />} />
      <Route path="/online" element={<Online />} />
      <Route path="/create" element={<Create />} />
      <Route path="/explore" element={<Explore />} />
      <Route path="/character/:id" element={<Character />} />
      <Route path="/decks" element={<Decks />} />
      <Route path="/leaderboard" element={<Leaderboard />} />
      <Route path="/dev/chars" element={<CharLab />} />
      {import.meta.env.VITE_DEV_TOOLS === '1' && <Route path="/dev/netbot" element={<NetBot />} />}
    </Routes>
  </Suspense></BrowserRouter></React.StrictMode>);

import React from 'react';
import { LandingScreen } from './components/lobby/LandingScreen';
import { RoomLobby } from './components/lobby/RoomLobby';
import { GameTable } from './components/table/GameTable';
import { useGameController } from './hooks/useGameController';

export function App(): React.ReactElement {
  const ctrl = useGameController();

  if (!ctrl.roomState) {
    return (
      <LandingScreen
        profile={ctrl.profile}
        initialInviteCode={ctrl.initialInviteCode}
        connectionStatus={ctrl.connectionStatus}
        connectionError={ctrl.connectionError}
        toastMessage={ctrl.toastMessage}
        onUpdateProfile={ctrl.updateProfile}
        onCreateRoom={(p) => ctrl.createRoom(p)}
        onQuickPlay={(p) => ctrl.quickPlayOffline(p)}
        onJoinRoom={(code, p) => ctrl.joinRoom(code, p)}
        onCancelJoin={ctrl.leaveRoom}
      />
    );
  }

  if (ctrl.roomState.phase === 'LOBBY') {
    return (
      <RoomLobby
        roomState={ctrl.roomState}
        connectionStatus={ctrl.connectionStatus}
        connectionError={ctrl.connectionError}
        toastMessage={ctrl.toastMessage}
        onLeave={ctrl.leaveRoom}
        onRetryOnline={ctrl.retryHostOnline}
        onSetRules={ctrl.setRules}
        onToggleSeatSlot={ctrl.toggleSeatSlot}
        onToggleReady={ctrl.toggleReady}
        onStartRound={ctrl.startRound}
      />
    );
  }

  return (
    <GameTable
      roomState={ctrl.roomState}
      activeEmotes={ctrl.activeEmotes}
      activeTaunts={ctrl.activeTaunts}
      activeBanner={ctrl.activeBanner}
      toastMessage={ctrl.toastMessage}
      soundMuted={ctrl.soundMuted}
      voiceEnabled={ctrl.voiceEnabled}
      tableTheme={ctrl.tableTheme}
      onToggleMute={ctrl.toggleSoundMuted}
      onToggleVoice={ctrl.toggleVoiceEnabled}
      onSetTheme={ctrl.setTableTheme}
      onLeave={ctrl.leaveRoom}
      onPlayCards={ctrl.playCards}
      onPassTurn={ctrl.passTurn}
      onSendEmote={ctrl.sendEmote}
      onSendTaunt={ctrl.sendTaunt}
      onNewRound={ctrl.startRound}
      onReturnToLobby={ctrl.returnToLobby}
    />
  );
}

export default App;

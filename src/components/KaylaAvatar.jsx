import { Room, RoomEvent, Track } from 'livekit-client';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const KaylaAvatar = forwardRef(function KaylaAvatar({ livekitUrl, livekitToken }, ref) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const roomRef = useRef(null);

  useImperativeHandle(ref, () => ({
    speak(text) {
      const room = roomRef.current;
      if (!room) return;
      const encoder = new TextEncoder();
      const data = encoder.encode(
        JSON.stringify({
          event_type: 'avatar.speak_text',
          text: text,
        }),
      );
      room.localParticipant.publishData(data, {
        reliable: true,
        topic: 'agent-control',
      });
    },
  }));

  useEffect(() => {
    if (!livekitUrl || !livekitToken) return;
    const room = new Room();
    roomRef.current = room;
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video) {
        track.attach(videoRef.current);
      }
      if (track.kind === Track.Kind.Audio) {
        track.attach(audioRef.current);
      }
    });

    room
      .connect(livekitUrl, livekitToken)
      .then(() => {
        setTimeout(() => {
          const encoder = new TextEncoder();
          const data = encoder.encode(
            JSON.stringify({
              event_type: 'avatar.interrupt',
            }),
          );
          room.localParticipant.publishData(data, {
            reliable: true,
            topic: 'agent-control',
          });
        }, 300);
      })
      .catch(console.error);

    return () => {
      room.disconnect();
    };
  }, [livekitUrl, livekitToken]);

  return (
    <div
      style={{
        width: '162px',
        height: '210px',
        borderRadius: '81px 81px 22px 22px',
        background: 'linear-gradient(160deg, #c4b0ff, #9d7ef5, #7c3aed)',
        border: '3px solid rgba(255,255,255,0.85)',
        overflow: 'hidden',
        boxShadow:
          '0 6px 0px rgba(109,40,217,0.25), 0 14px 0px rgba(109,40,217,0.12), 0 32px 48px rgba(109,40,217,0.35)',
        position: 'relative',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'top center',
        }}
      />
      <audio ref={audioRef} autoPlay playsInline controls style={{ display: 'none' }} />
    </div>
  );
});

export default KaylaAvatar;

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
        const data = encoder.encode(JSON.stringify({
            event_type: 'avatar.speak_text',
            text: text
        }));
        room.localParticipant.publishData(data, {
            reliable: true,
            topic: 'agent-control'
        });
        }
    }));

    useEffect(() => {
        if (!livekitUrl || !livekitToken) return;
        const room = new Room();
        roomRef.current = room;
        document.addEventListener('click', () => {
            if (window.AudioContext || window.webkitAudioContext) {
              const ctx = new (window.AudioContext || window.webkitAudioContext)();
              ctx.resume();
            }
          }, { once: true });
        room.on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === Track.Kind.Video) {
                track.attach(videoRef.current);
            }
            if (track.kind === Track.Kind.Audio) {
                track.attach(audioRef.current);
            }
            });

            room.connect(livekitUrl, livekitToken).then(() => {
    setTimeout(() => {
        const encoder = new TextEncoder();
        const data = encoder.encode(JSON.stringify({
        event_type: 'avatar.interrupt',
        }));
        room.localParticipant.publishData(data, {
        reliable: true,
        topic: 'agent-control'
        });
    }, 300);
    }).catch(console.error);

            return () => {
            room.disconnect();
            };
    }, [livekitUrl, livekitToken]);

    return (
        <div style={{ width: '100%', maxWidth: '420px', height: '280px', borderRadius: '14px', overflow: 'hidden', background: '#12121a' }}>
        <video
            ref={videoRef}
            autoPlay
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        <audio ref={audioRef} autoPlay playsInline controls style={{ display: 'none' }} />
        </div>
    );
});

export default KaylaAvatar;
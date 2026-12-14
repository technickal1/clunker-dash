// The web game's sounds (Nick's Pixabay files, sfx/CREDITS.txt) and music: a boing and a whoosh at the launch, a boost,
// a splash, the inside-the-car drive loop (louder and higher the faster it goes) and wind while gliding.
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace Clunker
{
    public class Sound : MonoBehaviour
    {
        readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();
        AudioSource shots, drive, wind, music;
        static readonly Dictionary<string, float> LOUD = new Dictionary<string, float> { { "boing", .8f }, { "whoosh", .55f }, { "splash", .7f }, { "boost", .6f } };

        AudioClip Clip(string n) { if (!clips.TryGetValue(n, out var c)) { c = Resources.Load<AudioClip>("Audio/" + n); clips[n] = c; } return c; }
        AudioSource Source(string clip, bool loop, float vol)
        {
            var s = gameObject.AddComponent<AudioSource>(); s.playOnAwake = false; s.spatialBlend = 0; s.loop = loop; s.volume = vol;
            if (clip != null) { s.clip = Clip(clip); if (loop && s.clip != null) s.Play(); }
            return s;
        }
        void Awake()
        {
            shots = Source(null, false, 1);
            drive = Source("drive", true, 0); wind = Source("wind", true, 0);
            music = Source("music", true, .35f);
        }
        public void Shot(string n, float vol, float delay = 0)
        {
            var c = Clip(n); if (c == null) return;
            float v = vol * (LOUD.TryGetValue(n, out var l) ? l : .7f);
            if (delay <= 0) shots.PlayOneShot(c, v); else StartCoroutine(Later(c, v, delay));
        }
        IEnumerator Later(AudioClip c, float v, float t) { yield return new WaitForSeconds(t); shots.PlayOneShot(c, v); }
        public void Loops(bool moving, Car S)
        {
            bool rolling = moving && !S.air, flying = moving && S.gliding;
            Ease(drive, rolling ? Mathf.Min(1, S.v / 35) * .2f : 0, .8f + .45f * Mathf.Min(1, S.v / 70), 12);
            Ease(wind, flying ? .14f + .12f * Mathf.Min(1, S.v / 60) : 0, .9f + .25f * Mathf.Min(1, S.v / 80), 4);
        }
        static void Ease(AudioSource s, float vol, float pitch, float rate)
        {
            float k = Mathf.Min(1, Time.deltaTime * rate);
            s.volume += (vol - s.volume) * k; s.pitch += (pitch - s.pitch) * k;
            if (!s.isPlaying && s.clip != null) s.Play();
        }
    }
}

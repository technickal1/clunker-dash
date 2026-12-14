// Dust kicked up by a landing or a crash, and smoke from a dented car: one Unity particle system for both.
using UnityEngine;

namespace Clunker
{
    public class Dust : MonoBehaviour
    {
        ParticleSystem ps;
        public static Dust Make(Transform parent, Material unused)
        {
            var go = new GameObject("Dust"); go.transform.SetParent(parent, false);
            var dust = go.AddComponent<Dust>();
            var ps = dust.ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main; main.loop = false; main.playOnAwake = false; main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 300; main.startSpeed = 0; main.gravityModifier = -.05f;
            var em = ps.emission; em.enabled = false;
            var sh = ps.shape; sh.enabled = false;
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient(); g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0, 0), new GradientAlphaKey(.9f, .12f), new GradientAlphaKey(0, 1) });
            col.color = g;
            var size = ps.sizeOverLifetime; size.enabled = true; size.size = new ParticleSystem.MinMaxCurve(1, AnimationCurve.Linear(0, .45f, 1, 1.4f));
            var lv = ps.limitVelocityOverLifetime; lv.enabled = true; lv.limit = 6; lv.dampen = .08f;
            var r = go.GetComponent<ParticleSystemRenderer>();
            r.sharedMaterial = Resources.Load<Material>("Materials/ClunkerPuff");
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            ps.Play();
            return dust;
        }
        /// <summary>n puffs at p, thrown out at up to sp m/s.</summary>
        public void Puffs(Vector3 p, int n, float sp)
        {
            for (int i = 0; i < n; i++)
                ps.Emit(new ParticleSystem.EmitParams { position = p, velocity = new Vector3((Random.value - .5f) * 2 * sp, .6f + Random.value * sp, (Random.value - .5f) * 2 * sp), startSize = 1.3f, startLifetime = 1, startColor = new Color(.86f, .78f, .64f) }, 1);
        }
        public void Smoke(Vector3 p) => ps.Emit(new ParticleSystem.EmitParams { position = p, velocity = new Vector3(.3f, 1.4f, -3f), startSize = 1.1f, startLifetime = 1.6f, startColor = new Color(.42f, .42f, .45f) }, 1);
        public void Clear() => ps.Clear();
    }
}

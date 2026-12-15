// Clunker Dash's first road, Meadow Hills, in Unity: a side-by-side test against the web game (Three.js/WebGL).
// The rules are game.js's, ported line by line (step, carBody, landed, crashCheck, letGo, finish), at the same 60 steps
// a second, so a launch goes as far here as there. The road, cars and things are the web game's own meshes
// (meadow.bytes). What's Unity's own: the lighting (a real sun with soft shadows), the sky, post-processing and sound.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Clunker
{
    public class Game : MonoBehaviour
    {
        // The scene can be empty: the game builds everything it needs.
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot() { if (FindAnyObjectByType<Game>() == null) new GameObject("Clunker Dash").AddComponent<Game>(); }

        const float DT = 1f / 60, PULL_PERIOD = 1.6f, GOLD = .86f, BACK = 1.5f;
        const float W_SPRING = 18.85f, W_ROLL = 15.7f, ZETA = .5f, PUSH_T = .15f;

        public MeadowData D;
        public Save save;
        public Car S = new Car();
        Prev P;
        public Mode mode = Mode.Title;
        float modeAt;
        public Stats st;
        readonly Controls input = new Controls();
        Hud hud;
        Camera cam;
        Light sun;
        Material lit, unlit, backdrop;
        float acc, clock, nowMs;
        int runId;
        float[] hits, hitV; int thingAt;
        float wing; // how open the glider's wings are, 0 to 1
        // the camera: where it is and what it looks at, eased toward where it wants to be (game.js cam)
        Vector3 camEye = new Vector3(0, 4, -12), camAt = new Vector3(0, 1, 0); float camFov = 1, camD; bool snap = true, camDSet;
        float titleT;
        public string toast = ""; public bool toastGold; public float toastAt = -9;
        public int garageAt;
        public readonly string[] SHOP = { "launcher", "car", "income", "glider" };
        Sound sound;
        Dust dust;

        void Start()
        {
            Application.targetFrameRate = 60;
            // the web build uses the PC look (full resolution, 2048 soft shadows); phones and tablets in a browser get
            // the Mobile one (80% resolution, harder shadows), as the Android build does
            if (Application.isMobilePlatform && QualitySettings.names.Length > 1) QualitySettings.SetQualityLevel(0, true);
            D = MeadowData.Load(); Road.Use(D);
            save = Save.Load();
            st = Econ.Of(save);
            BuildLook();
            BuildWorld();
            sound = gameObject.AddComponent<Sound>();
            dust = Dust.Make(transform, unlit);
            hud = gameObject.AddComponent<Hud>(); hud.Init(this);
            Reset(); SetMode(Mode.Title);
        }

        // ---------- How it looks: Unity's own lights, sky, fog and post-processing ----------
        void BuildLook()
        {
            lit = new Material(Resources.Load<Material>("Materials/ClunkerLit")) { mainTexture = D.palette };
            lit.SetTexture("_BaseMap", D.palette);
            unlit = new Material(Resources.Load<Material>("Materials/ClunkerUnlit"));
            unlit.SetTexture("_BaseMap", D.palette);
            backdrop = new Material(Resources.Load<Material>("Materials/ClunkerBackdrop"));
            backdrop.SetTexture("_BaseMap", D.palette);
            Color C(float[] a) => new Color(a[0], a[1], a[2]);
            Color fog = C(D.fog), sky = C(D.sky);
            backdrop.SetColor("_FogColor", fog);

            // The sun: the web game's light rig (gfx.js), with x mirrored. It points from the sun.
            var lg = new GameObject("Sun"); sun = lg.AddComponent<Light>();
            sun.type = LightType.Directional; sun.shadows = LightShadows.Soft; sun.shadowStrength = .75f;
            sun.color = new Color(1f, .95f, .86f); sun.intensity = 1.35f;
            var dir = Road.W(D.lightDir[0], D.lightDir[1], D.lightDir[2]).normalized;
            lg.transform.rotation = Quaternion.LookRotation(-dir);
            RenderSettings.sun = sun;
            // light from the sky above and the ground below, as the rig's sky and ground terms
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = C(D.skyLight) * 1.05f;
            RenderSettings.ambientEquatorColor = Color.Lerp(C(D.skyLight), C(D.groundLight), .5f) * .95f;
            RenderSettings.ambientGroundColor = C(D.groundLight) * .8f;
            var skyMat = Resources.Load<Material>("Materials/ClunkerSky");
            if (skyMat != null) { RenderSettings.skybox = skyMat; }
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = fog;
            RenderSettings.fogStartDistance = 90; RenderSettings.fogEndDistance = 420;

            var cg = new GameObject("Camera"); cam = cg.AddComponent<Camera>(); cg.tag = "MainCamera";
            cam.nearClipPlane = .3f; cam.farClipPlane = 1100; cam.clearFlags = skyMat != null ? CameraClearFlags.Skybox : CameraClearFlags.SolidColor; cam.backgroundColor = sky;
            cg.AddComponent<AudioListener>();
            var cd = cam.GetUniversalAdditionalCameraData();
            cd.renderPostProcessing = true; cd.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing; cd.antialiasingQuality = AntialiasingQuality.High;
            if (GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset urp)
            { // shadows hug what casts them (the default biases lifted the car's off its wheels), and stay sharp near the car
                urp.shadowDistance = 140; urp.shadowCascadeCount = 2; urp.shadowDepthBias = .6f; urp.shadowNormalBias = .3f;
            }

            // post-processing: filmic tone, a little glow on the brightest things, colors a touch richer
            var vg = new GameObject("Post"); var vol = vg.AddComponent<Volume>(); vol.isGlobal = true;
            var prof = ScriptableObject.CreateInstance<VolumeProfile>();
            var tm = prof.Add<Tonemapping>(true); tm.mode.Override(TonemappingMode.Neutral);
            var bl = prof.Add<Bloom>(true); bl.intensity.Override(.35f); bl.threshold.Override(1.05f); bl.scatter.Override(.6f);
            var ca = prof.Add<ColorAdjustments>(true); ca.saturation.Override(12); ca.postExposure.Override(.15f); ca.contrast.Override(6);
            var vi = prof.Add<Vignette>(true); vi.intensity.Override(.18f); vi.smoothness.Override(.5f);
            vol.profile = prof;
        }

        void BuildWorld()
        {
            var world = new GameObject("Meadow Hills").transform;
            for (int k = D.firstPiece; k <= D.lastPiece; k++)
            {
                if (!D.meshes.TryGetValue("piece" + k, out var m)) continue;
                var go = new GameObject("Piece " + k); go.transform.SetParent(world, false);
                go.AddComponent<MeshFilter>().sharedMesh = m;
                var mr = go.AddComponent<MeshRenderer>(); mr.sharedMaterial = lit; mr.shadowCastingMode = ShadowCastingMode.On; mr.receiveShadows = true;
                go.isStatic = true;
            }
        }

        // ---------- Modes ----------
        public void SetMode(Mode m) { mode = m; modeAt = Time.time; if (m == Mode.Garage) garageAt = FirstBuyable(); hud?.Show(m); }
        public float SinceMode => Time.time - modeAt;
        public void Pop(string text, bool gold = false) { toast = text; toastGold = gold; toastAt = Time.time; if (text.StartsWith("Boost")) sound.Shot("boost", .8f); }

        void Reset()
        {
            st = Econ.Of(save);
            S = new Car(); P = Prev.Of(S); snap = true; camDSet = false; thingAt = 0; runId++;
            hits = new float[D.things.Length]; hitV = new float[D.things.Length];
            for (int i = 0; i < D.things.Length; i++) if (D.things[i].kind == "part" && save.HasPart(D.things[i].i)) hits[i] = -1;
            dust.Clear();
        }
        bool RampsOn => save.glider > 0; // Meadow's ramps come out once the glider is built (roads.js rampsWith)

        // ---------- A frame ----------
        void Update()
        {
            input.Read();
            nowMs = Time.time * 1000;
            switch (mode)
            {
                case Mode.Title: if (input.okDown && SinceMode > .3f) { Reset(); SetMode(Mode.Ready); } if (input.back && Application.platform == RuntimePlatform.Android) Application.Quit(); break; // Back on the title leaves, as TV apps do
                case Mode.Ready: if (input.okDown && SinceMode > .3f) { S.pullT = 0; SetMode(Mode.Pull); } if (input.back) SetMode(Mode.Garage); break;
                case Mode.Pull: if (input.okUp || !input.okHeld && SinceMode > .3f) LetGo(); break; // (a quick tap pulls a little and lets go)
                case Mode.Run: case Mode.Stop: if (input.down && S.gliding) { S.gliding = false; } break;
                case Mode.End: if (input.okDown && SinceMode > .9f) SetMode(Mode.Garage); break;
                case Mode.Garage: GarageInput(); break;
            }
            acc += Mathf.Min(Time.deltaTime, .25f);
            while (acc >= DT) { Step(); acc -= DT; }
            Draw(acc / DT, Time.deltaTime);
            sound.Loops(mode == Mode.Run || mode == Mode.Stop, S);
        }

        // ---------- Game steps: game.js step(), for Meadow Hills ----------
        void Step()
        {
            P = Prev.Of(S);
            clock += DT;
            if (mode == Mode.Pull)
            {
                S.pullT += DT;
                float t = (S.pullT / PULL_PERIOD) % 1; S.power = t < .5f ? t * 2 : 2 - t * 2; // up, then down
                S.pull += (S.power * BACK - S.pull) * Mathf.Min(1, DT * 14);
                S.d = -S.pull; S.springD = S.d - 1.95f;
                if (S.pullT > 9) LetGo(); // nobody let go: off it goes anyway
                return;
            }
            if (mode != Mode.Run && mode != Mode.Stop) { if (S.springD < -1.95f) S.springD = Mathf.Min(-1.95f, S.springD + DT * 30); return; }
            S.runT += DT;
            float v0 = S.v, side0 = S.vu + S.drift;
            float slope = Road.SlopeAt(S.d), RW = Road.RW;
            bool grass = !S.air && Mathf.Abs(S.u) > RW - .3f;
            float grassK = S.air ? 0 : Mathf.Clamp01((Mathf.Abs(S.u) - (RW - .55f)) / .5f);
            float a = -9.8f * slope * (slope > 0 ? st.climb : .92f) - st.roll - st.drag * S.v * S.v - grassK * 2.4f;
            if (S.air) a = -st.drag * S.v * S.v - (S.gliding ? st.glide.drag : 0); // in the air only the wind slows it
            else if (mode == Mode.Stop) a -= S.finished ? 9 : 3.5f; // past the finish banner it brakes hard
            float top = st.top * (1 - .1f * Mathf.Min(S.damage, 4)); // a bashed-up car can't go as fast
            if (S.launchV > 0) { S.pushT += DT; float k = Mathf.Min(1, S.pushT / PUSH_T); S.v = S.launchV * (1 - (1 - k) * (1 - k)); if (k >= 1) S.launchV = 0; } // the plate's shove, easing out
            else S.v = Mathf.Clamp(S.v + a * DT, 0, Mathf.Max(top, S.v));
            // steering answers at once, then settles; a jump barely steers, a glide does
            float want = input.steer * Mathf.Min(8, S.gliding ? 2.6f + .05f * S.v : S.air ? 1.2f : 3.4f + .07f * S.v);
            S.vu += (want - S.vu) * Mathf.Min(1, DT * 12);
            if (!S.air) { float lim = S.v * .6f + .5f; S.vu = Mathf.Clamp(S.vu, -lim, lim); }
            // on a bend the car runs wide a little, so steering matters
            S.drift = S.air ? S.drift * (1 - DT * 2) : Mathf.Clamp(S.drift + Road.CurveDDX(S.d) * S.v * S.v * .35f * DT, -4, 4) * (1 - DT * .8f);
            S.u += (S.vu + S.drift) * DT;
            if (grass) S.vu += (Road.GroundAt(-S.u - .5f, S.d) - Road.GroundAt(-S.u + .5f, S.d)) * -6 * DT; // the bank leans it back toward the road
            if (Mathf.Abs(S.u) > Road.OFF) { S.u = Mathf.Sign(S.u) * Road.OFF; S.vu = 0; S.drift = 0; S.v *= 1 - .8f * DT; S.scrape = .25f; } // the hills stop it
            if (mode == Mode.Run && Mathf.Abs(S.u) > RW && (!S.air || S.y - Road.BaseY(S.u, S.d) < 2.5f)) CrashCheck(); // high enough flies over the trees
            S.scrape = Mathf.Max(0, S.scrape - DT); S.shake = Mathf.Max(0, S.shake - DT);
            S.d += S.v * DT;
            S.spin += S.v * DT / CarNow.r;
            if (S.ramp != null)
            { // up the ramp, and off its lip into the air
                var r = S.ramp;
                if (Mathf.Abs(r.u - S.u) > r.hw + .7f || S.v < 1.6f) S.ramp = null; // steered off its side, or too slow
                else if (S.d >= r.d + r.hl)
                {
                    S.ramp = null; S.air = true; S.jumps++; S.y = Road.BaseY(S.u, S.d) + D.ramp.h; S.vy = Mathf.Clamp(S.v * .32f, 3.5f, 9);
                    S.ap = S.gp; S.apv = .3f; // it leaves with the ramp's tilt, nose still lifting
                    Pop("Jump!");
                }
            }
            if (S.air)
            {
                S.airT += DT;
                S.vy -= 9.8f * DT;
                if (CanGlide && S.vy < 1.5f) { S.gliding = S.glided = true; S.glideT = 0; Pop("Glide!", true); } // the wings open by themselves near the top
                if (S.gliding && ((S.glideT += DT) > st.glide.time || S.finished)) S.gliding = false;
                if (S.gliding) { float w = -st.glide.sink; if (S.vy < w) S.vy += (w - S.vy) * Mathf.Min(1, DT * 5); } // the wings hold the fall to the sink rate
                S.y += S.vy * DT;
                float g = Road.BaseY(S.u, S.d);
                if (S.y <= g)
                { // touch down
                    S.vn = S.vy - S.v * Road.SlopeAt(S.d); // landing on a downslope is the soft way
                    bool hard = S.vn < -6;
                    Landed(S.vn, g);
                    if (hard) { S.v *= .9f; S.shake = .2f; }
                    S.air = false; S.gliding = false; S.glided = false; S.y = g; S.vy = 0;
                }
            }
            if (S.springD < S.d - 1.95f && S.springD < -1.95f) { S.springD = Mathf.Min(-1.95f, S.d - 1.95f); if (S.springD >= -1.95f) S.ringT = 0; } // the spring rings
            if (S.ringT >= 0) S.ringT += DT;
            S.topSpeed = Mathf.Max(S.topSpeed, S.v);
            var T = D.things;
            while (thingAt < T.Length && T[thingAt].d < S.d - 4) thingAt++;
            float high = S.air ? S.y - Road.BaseY(S.u, S.d) : 0; // how far the wheels are off the ground
            if (mode == Mode.Run) for (int i = thingAt; i < T.Length && T[i].d < S.d + 4; i++)
            {
                var t = T[i];
                if (hits[i] != 0 || Mathf.Abs(t.d - S.d) > t.hl + 1.8f || Mathf.Abs(t.u - S.u) > t.hw + .85f) continue;
                if (t.kind == "part")
                { // the car's middle is about .8 m up: it has to be near the part's height
                    if (Mathf.Abs(high + .8f - t.h) > 1.7f) continue;
                    hits[i] = S.runT + 1e-4f; S.gotPart = true;
                    save.parts |= 1 << t.i; int n = save.PartsFound;
                    if (n >= D.glider.parts && save.glider == 0) { save.glider = 1; S.earned = true; st = Econ.Of(save); Pop("You built the " + D.glider.full + "!", true); }
                    else Pop(D.glider.name + " part " + n + " of " + D.glider.parts + "!", true);
                    save.Store();
                    continue;
                }
                if (high > .5f) continue; // flying over it
                if (t.kind == "ramp") { if (RampsOn && !S.air && S.ramp == null && S.d < t.d + t.hl - .3f && Mathf.Abs(t.u - S.u) < t.hw + .4f) { S.ramp = t; hits[i] = S.runT + 1e-4f; } continue; }
                hits[i] = S.runT + 1e-4f;
                if (t.kind == "boost") { S.v += 3; Pop("Boost!", true); }
                else if (t.kind == "cone") { hitV[i] = S.v; if (!(Mathf.Abs(t.d - S.bonkD) < 2)) { S.v *= .75f; Pop("Bonk!"); } S.bonkD = t.d; } // a row of cones slows the car once
                else if (t.kind == "puddle") { S.v *= .8f; Pop("Splash!"); sound.Shot("splash", .8f); }
            }
            CarBody(v0, side0);
            while (S.flag < D.flags.Length && S.d >= D.flags[S.flag])
            {
                int b = Mathf.RoundToInt(D.bonus[S.flag] * st.income); S.coins += b;
                S.flag++;
                if (S.flag == D.flags.Length) { S.finished = true; S.finishT = S.runT; SetMode(Mode.Stop); Pop("Finish! +" + b + " coins", true); }
                else Pop("Bonus! +" + b + " coins", true);
            }
            // a long crawl ends the run too, after 3 s
            S.slowT = mode == Mode.Run && !S.air && S.v < 4.5f ? S.slowT + DT : 0;
            if (mode == Mode.Run && (S.v < 1.6f || S.slowT > 3) && S.runT > 1 && !S.air) SetMode(Mode.Stop);
            if (mode == Mode.Stop && S.v <= 0 && !S.air) Finish();
        }

        public CarFacts CarNow => D.cars[Mathf.Clamp(save.car, 0, 10)];
        bool CanGlide => S.air && !S.gliding && !S.glided && !S.finished && st.glide != null;

        // ---------- The car's body: springs, heading, the nose in the air (display only) ----------
        void Spring(ref float p, ref float q, float x0, float w, float f, float lim)
        {
            q += (-w * w * (p - x0) - 2 * ZETA * w * q + f) * DT; p += q * DT;
            if (p > lim) { p = lim; if (q > 0) q = 0; } else if (p < -lim) { p = -lim; if (q < 0) q = 0; }
        }
        float GroundPitch(float d)
        {
            float p = Mathf.Atan(Road.SlopeAt(d) * 2) * .5f;
            if (S.ramp != null) { var r = S.ramp; float k = Mathf.Clamp01((d - (r.d - r.hl)) / (2 * r.hl)); p += Mathf.Atan(D.ramp.h / (2 * r.hl)) * Mathf.Min(1, k * 4); }
            return p;
        }
        static float Rnd() => Random.value - .5f;
        void CarBody(float v0, float side0)
        {
            bool ground = !S.air; float v = S.v, side = S.vu + S.drift, RW = Road.RW;
            float rough = ground ? (Mathf.Abs(S.u) > RW ? Mathf.Min(1, v / 12) : Mathf.Min(1, v / 30) * .12f) : 0;
            float fp = (ground ? .25f * (v - v0) / DT : 0) + Rnd() * 50 * rough;
            float fh = (ground ? -(Road.RoadY(S.d + 2) - 2 * Road.RoadY(S.d) + Road.RoadY(S.d - 2)) / 4 * v * v * 3 : 0) + Rnd() * 220 * rough;
            float lean = ground && !S.gliding ? Mathf.Clamp(-S.vu * .02f, -.08f, .08f) + Mathf.Clamp(Road.CurveDDX(S.d) * v * v * .012f, -.04f, .04f) : 0;
            float fr = (ground ? -.33f * (side - side0) / DT : 0) + Rnd() * 60 * rough;
            Spring(ref S.bh, ref S.bhv, 0, W_SPRING, fh, .12f); Spring(ref S.bp, ref S.bpv, 0, W_SPRING, fp, .2f); Spring(ref S.br, ref S.brv, lean, W_ROLL, fr, .14f);
            float want = -Mathf.Atan2(side, Mathf.Max(v, 3)) * 1.15f;
            S.hd += (want - S.hd) * Mathf.Min(1, DT * 10);
            Spring(ref S.hk, ref S.hkv, 0, 12.6f, 0, .7f);
            S.ws += (input.steer * .35f * (1 - Mathf.Clamp(v / 45, 0, .6f)) - S.ws) * Mathf.Min(1, DT * 14);
            if (ground) { S.gp = GroundPitch(S.d); S.ap = S.gp; S.apv = 0; }
            else { float w = Mathf.Atan(S.vy / Mathf.Max(v, 5)) * (S.gliding ? .35f : .7f); S.apv *= 1 - DT * 3; S.ap += S.apv * DT + (w - S.ap) * Mathf.Min(1, DT * (S.gliding ? 4 : 2.5f)); }
        }
        void Landed(float vn, float g)
        {
            S.bhv += Mathf.Min(0, vn) * .35f;
            float gp = GroundPitch(S.d); S.bp = Mathf.Clamp(S.ap - gp, -.12f, .12f); S.bpv = 0; S.ap = gp; S.apv = 0;
            if (vn < -2.5f)
            {
                float x = Road.SurfCurve(S.d) - S.u; int n = Mathf.Min(4, Mathf.RoundToInt(-vn / 2));
                foreach (var (dx, dz) in new[] { (-.9f, 1.3f), (.9f, 1.3f), (-.9f, -1.3f), (.9f, -1.3f) }) dust.Puffs(Road.W(x + dx, g + .2f, S.d + dz), n, .8f);
            }
        }
        // Trees and rocks: a crash, a dent and smoke, and the car loses speed for the rest of the run. Bushes just slow it.
        void CrashCheck()
        {
            foreach (var o in D.scenery)
            {
                if (o.hitRun == runId || Mathf.Abs(o.d - S.d) > 1.9f + o.r || Mathf.Abs(-o.u - S.u) > .9f + o.r) continue;
                o.hitRun = runId;
                var kd = D.KindOf(o.kind); if (kd == null || kd.hit == "none") continue;
                if (kd.hit == "slow") { S.v *= kd.slow; if (kd.say != "") Pop(kd.say); continue; }
                float away = Mathf.Sign(S.u + o.u == 0 ? 1 : S.u + o.u);
                float x = Road.CurveX(o.d) + o.u, y = Road.GroundAt(o.u, o.d);
                dust.Puffs(Road.W(x + away * o.r * .5f, y + .4f, o.d - o.r * .5f), 5, 1.4f); S.hkv -= away * 6;
                S.v *= kd.slow; S.damage++; S.shake = .45f;
                S.vu = away * 4; // bounce off, away from it
                Pop(S.damage >= 3 ? "Ouch, the car is wrecked!" : kd.say != "" ? kd.say : "Crash!");
            }
        }
        void LetGo()
        {
            if (mode != Mode.Pull) return;
            float p = S.power;
            S.perfect = p >= GOLD;
            S.launchV = Mathf.Max(13, st.launch * (.4f + .6f * p)) * (S.perfect ? 1.15f : 1);
            S.pushT = 0; S.v = 0; S.ringA = .18f + .3f * p;
            S.runT = 0;
            Pop(S.perfect ? "Perfect!" : p > .6f ? "Good launch" : "Off you go", S.perfect);
            sound.Shot("boing", .6f + .4f * p); sound.Shot("whoosh", .5f + .5f * p, .14f);
            SetMode(Mode.Run);
        }
        public float lastDist, lastCoins; public bool lastBest;
        void Finish()
        {
            float dist = Mathf.Max(0, Mathf.Round(S.d));
            int drive = Mathf.RoundToInt(dist * st.income);
            float m = Mathf.Round(Mathf.Max(0, S.d) * 10) / 10; bool best = m > save.best;
            int earned = drive + S.coins;
            save.coins += earned; save.best = Mathf.Max(save.best, m); save.runs++;
            save.Store();
            lastDist = m; lastCoins = earned; lastBest = best && save.runs > 1;
            SetMode(Mode.End);
        }

        // ---------- The garage ----------
        int FirstBuyable() { for (int i = 0; i < SHOP.Length; i++) { int p = Econ.Price(D, save, SHOP[i]); if (p >= 0 && p <= save.coins) return i; } return SHOP.Length; }
        void GarageInput()
        {
            int n = SHOP.Length + 1; // the cards, then Drive
            if (input.left || input.up) garageAt = (garageAt + n - 1) % n;
            if (input.right || input.down) garageAt = (garageAt + 1) % n;
            int hit = input.pointerDown ? hud.GarageHit(input.pointer) : -1;
            if (hit >= 0) { garageAt = hit; GarageChoose(); return; }
            if (input.okDown && !input.pointerDown && SinceMode > .3f) GarageChoose();
        }
        void GarageChoose()
        {
            if (garageAt >= SHOP.Length) { Reset(); SetMode(Mode.Ready); return; }
            var kind = SHOP[garageAt]; int p = Econ.Price(D, save, kind);
            if (p < 0 || p > save.coins) { hud.Shake(garageAt); return; }
            save.coins -= p; save.AddLevel(kind); save.Store(); st = Econ.Of(save);
            sound.Shot("boost", .6f);
            hud.Show(mode);
        }

        // ---------- Drawing: game.js drawView(), with Unity doing the lighting ----------
        static Matrix4x4 Place(float x, float y, float z, float yaw = 0, float pitch = 0, float roll = 0, float sx = 1, float sy = 1, float sz = 1)
        { // gfx.js M4.place: R = Ry(yaw) * Rx(pitch) * Rz(roll), in the web game's axes
            float c = Mathf.Cos(yaw), s = Mathf.Sin(yaw), cp = Mathf.Cos(pitch), sp = Mathf.Sin(pitch), cr = Mathf.Cos(roll), sr = Mathf.Sin(roll);
            var m = Matrix4x4.identity;
            m.SetColumn(0, new Vector4((c * cr - s * sp * sr) * sx, cp * sr * sx, (-s * cr - c * sp * sr) * sx, 0));
            m.SetColumn(1, new Vector4((-c * sr - s * sp * cr) * sy, cp * cr * sy, (s * sr - c * sp * cr) * sy, 0));
            m.SetColumn(2, new Vector4(s * cp * sz, sp * sz, c * cp * sz, 0));
            m.SetColumn(3, new Vector4(x, y, z, 1));
            return m;
        }
        // The web game's matrix in Unity's mirrored x: F * M * F, with F = flip x. The meshes were mirrored on export.
        static Matrix4x4 Mirror(Matrix4x4 m)
        {
            for (int i = 1; i < 4; i++) { m[0, i] = -m[0, i]; m[i, 0] = -m[i, 0]; }
            return m;
        }
        void Render(string mesh, Matrix4x4 jsMatrix, bool shadow = true)
        {
            if (!D.meshes.TryGetValue(mesh, out var m)) return;
            var mat = D.unlit.TryGetValue(mesh, out var u) && u ? unlit : lit;
            var rp = new RenderParams(mat) { shadowCastingMode = shadow && mat == lit ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = true };
            Graphics.RenderMesh(rp, m, 0, Mirror(jsMatrix));
        }
        static float Mix(float a, float b, float k) => a + (b - a) * k;

        void Draw(float k, float dt)
        {
            float d = Mix(P.d, S.d, k), u = Mix(P.u, S.u, k), cx = Road.SurfCurve(d), cy = Road.SurfY(d) + .02f;
            float yaw = Mathf.Atan2(Road.CurveDX(d), 1) + Mix(P.hd, S.hd, k) + Mix(P.hk, S.hk, k);
            bool offRoad = Mathf.Abs(u) > Road.RW; float carX = cx - u, under = offRoad ? Road.GroundAt(-u, d) + .02f : cy;
            float carY = S.air ? (P.air ? Mix(P.y, S.y, k) : S.y) : under, pitch = GroundPitch(d);
            if (S.ramp != null) { var r = S.ramp; float kk = Mathf.Clamp01((d - (r.d - r.hl)) / (2 * r.hl)); carY += kk * D.ramp.h; }
            if (S.air) pitch = P.air ? Mix(P.ap, S.ap, k) : S.ap;
            float air = Mathf.Max(0, carY - under);
            float bank = offRoad && !S.air ? Mathf.Atan(Road.GroundAt(-u + .6f, d) - Road.GroundAt(-u - .6f, d)) * .8f : 0;
            Camera_(d, u, carX, carY, air, dt);

            // the launcher's moving parts
            if (camEye.z < 60)
            {
                float rt = Mix(P.ringT, S.ringT, k), ring = rt >= 0 && P.ringT >= 0 ? S.ringA * Mathf.Sin(rt * 37.7f) * Mathf.Exp(-rt * 8) : 0, sd = Mix(P.springD, S.springD, k) + ring;
                float y0 = Road.RoadY(0), len = Mathf.Max(.3f, sd - .3f - D.PEG);
                Render("spring" + Mathf.Clamp(save.launcher, 0, Econ.MAX_LAUNCHER), Place(0, y0, D.PEG, 0, 0, 0, 1, 1, len));
                Render("plate", Place(0, y0, sd + .05f));
            }
            // boost strips, cones, puddles, ramps and glider parts ahead
            var T = D.things;
            for (int i = Mathf.Max(0, thingAt - 2); i < T.Length; i++)
            {
                var t = T[i]; if (t.d > d + 220) break;
                float x = Road.SurfCurve(t.d) - t.u, y = Road.SurfY(t.d), ty = Mathf.Atan2(Road.CurveDX(t.d), 1), tp = Mathf.Atan(Road.SlopeAt(t.d));
                if (t.kind == "cone")
                {
                    if (hits[i] == 0) Render("cone", Place(x, y, t.d, ty));
                    else { float q = S.runT - hits[i]; if (q < 1.4f && q >= 0) Render("cone", Place(x + Mathf.Sign(t.u - S.u == 0 ? 1 : t.u - S.u) * -2 * q, y + 5 * q - 9 * q * q, t.d + (hitV[i] > 0 ? hitV[i] : 10) * .8f * q, ty + q * 9, q * 7)); }
                }
                else if (t.kind == "part") { if (hits[i] == 0) Render("part", Place(x, y + t.h + Mathf.Sin(nowMs * .003f + t.i) * .15f, t.d, nowMs * .0025f), false); }
                else if (t.kind == "ramp") { if (RampsOn) Render("ramp", Place(x, y + .03f, t.d, ty, tp, 0, t.hw / D.ramp.hw, 1, 1)); }
                else if (t.kind == "boost" || t.kind == "puddle") Render(t.kind, Place(x, y + .03f, t.d, ty, tp), false);
            }
            // the car: its wheels on the ground (mBase), the body on its springs above them (mCar)
            float roll = (S.gliding ? Mathf.Clamp(S.vu * .05f, -.3f, .3f) : 0) + bank + .035f * Mathf.Min(S.damage, 3);
            var mBase = Place(carX, carY, d, yaw, pitch, roll);
            var mCar = mBase * Place(0, .5f + Mix(P.bh, S.bh, k), 0, 0, Mix(P.bp, S.bp, k), Mix(P.br, S.br, k)) * Place(0, -.5f, 0);
            int stage = Mathf.Clamp(save.car, 0, 10); var cf = CarNow;
            Render("car" + stage, mCar);
            float spin = Mix(P.spin, S.spin, k), ws = Mix(P.ws, S.ws, k), hang = S.air ? .06f : 0;
            for (int w = 0; w < 4; w++)
            {
                float wx = cf.wheelAt[w * 3], wy = cf.wheelAt[w * 3 + 1], wz = cf.wheelAt[w * 3 + 2];
                Render("tire" + stage, mBase * Place(-wx, wy - hang, wz, wz > 0 ? -ws : 0, -spin)); // (wheelAt is mirrored: back to the web game's x)
            }
            // the glider: its wings open while gliding; it grows a little with each level
            wing += ((S.gliding ? 1 : 0) - wing) * Mathf.Min(1, dt * 7);
            if (wing > .03f) { int g = Mathf.Min(save.glider, 5); float span = (.9f + .05f * g) * wing; Render("glider", mCar * Place(-cf.mast[0], cf.mast[1] - .02f, cf.mast[2], 0, 0, 0, span, .3f + .7f * wing, .8f + .2f * wing)); }
            // smoke from a damaged car
            if (S.damage > 0 && (mode == Mode.Run || mode == Mode.Stop || mode == Mode.End) && Random.value < dt * 5 * Mathf.Min(S.damage, 3))
                dust.Smoke(Road.W(carX + (Random.value - .5f) * .6f, carY + 1.3f, d + 1.1f));
            // the far hills, riding with the camera (Unity's fog would hide them; they fade in their own shader)
            if (D.meshes.TryGetValue("mountains", out var mm)) Graphics.RenderMesh(new RenderParams(backdrop) { shadowCastingMode = ShadowCastingMode.Off, receiveShadows = false }, mm, 0, Matrix4x4.Translate(new Vector3(camEye.x, cy - 25, camEye.z)));
            hud.Tick(d, u);
        }

        // game.js's camera: close behind while driving, from the side before the launch, high behind at the end,
        // slowly circling on the title and in the garage. Eye and target ease toward where they want to be.
        void Camera_(float d, float u, float carX, float carY, float air, float dt)
        {
            float ex, ey, ez, lx, ly, lz, fov = 1;
            const float back0 = 5, up0 = 2.4f, ahead0 = 11, look0 = .7f; // the Close camera (Nick's default)
            if (mode == Mode.Garage || mode == Mode.Title)
            {
                titleT += dt;
                if (mode == Mode.Garage) { float a = Mathf.Sin(titleT * .3f) * .55f; ex = carX + Mathf.Sin(a) * 8.5f; ey = carY + 1.4f; ez = d + Mathf.Cos(a) * 8.5f; lx = carX; ly = carY - 1.7f; lz = d; }
                else { float a = .6f + Mathf.Sin(titleT * .25f) * .5f; ex = carX + Mathf.Sin(a) * 7.5f; ey = carY + 2.6f; ez = d + Mathf.Cos(a) * 7.5f; lx = carX; ly = carY + 1; lz = d + .5f; }
            }
            else if (mode == Mode.End) { ex = carX + 4; ey = carY + 9.5f; ez = d - 7; lx = carX; ly = carY + .5f; lz = d + 2; }
            else
            {
                bool moving = mode == Mode.Run || mode == Mode.Stop; float fast = moving ? Mathf.Clamp01((S.v - 30) / 60) : 0, back = moving ? back0 + 2.2f * fast : 10.5f, b = d - back;
                float follow = Mathf.Abs(u) > Road.RW ? .9f : .75f;
                ex = Road.CurveX(b) - u * follow; ey = Road.RoadY(b) + (moving ? up0 + .5f * fast : 5.6f) + air * .75f + wing * (1.4f + back0 * .1f); ez = b;
                float ah = d + (moving ? ahead0 : 5); lx = Road.CurveX(ah) - u * (follow - .1f); ly = Road.RoadY(ah) + (moving ? look0 : .2f) + air * .6f; lz = ah;
                if (!moving) { ex = carX - 5.5f; ey = Road.RoadY(d) + 3.6f; ez = d - 7.5f; lx = carX - .5f; ly = Road.RoadY(d) + .5f; lz = d - 1.8f; }
                fov = 1 + Mathf.Clamp(S.v / 60, 0, .2f);
            }
            if (S.shake > 0) { float j = S.shake * .6f; ex += (Random.value - .5f) * j; ey += (Random.value - .5f) * j; }
            // ride along with the car before easing toward the new spot, so at speed the camera doesn't trail behind
            if (camDSet && !snap) { float dz = d - camD; camEye.z += dz; camAt.z += dz; }
            camD = d; camDSet = true;
            float kk = snap ? 1 : 1 - Mathf.Exp(-dt * (mode == Mode.Title || mode == Mode.Garage ? 2 : 5)); snap = false;
            camEye += (new Vector3(ex, ey, ez) - camEye) * kk; camAt += (new Vector3(lx, ly, lz) - camAt) * kk; camFov += (fov - camFov) * kk;
            float gy = Road.GroundAt(camEye.x - Road.CurveX(camEye.z), camEye.z) + 1.2f; if (camEye.y < gy) camEye.y = gy;
            // (camEye and camAt are in the web game's axes)
            var eye = Road.W(camEye.x, camEye.y, camEye.z);
            cam.transform.position = eye;
            cam.transform.rotation = Quaternion.LookRotation(Road.W(camAt.x, camAt.y, camAt.z) - eye, Vector3.up);
            cam.fieldOfView = camFov * Mathf.Rad2Deg;
        }
    }
}

// What's on screen over the road, in the web game's layout: coins top left, the road's progress across the top, speed
// small top right, a pop in the middle for boosts and bonuses, the launch prompt and power meter, the end card, the
// garage's four cards and the title. Built in code with Unity's UI (uGUI), in Baloo 2 like the web game.
using UnityEngine;
using UnityEngine.UI;

namespace Clunker
{
    public class Hud : MonoBehaviour
    {
        Game G;
        Font font;
        Sprite round, dot;
        RectTransform root, runHud, power, powerFill, bar, barFill, barCar, title, end, garage;
        Text coins, parts, speed, pop, prompt, endTitle, endDist, endCoins, endBest, endExtra, endPrompt, garageCoins, garageHint;
        Image powerFillImg;
        readonly RectTransform[] cards = new RectTransform[5];
        readonly Text[] cardName = new Text[5], cardLevel = new Text[5], cardPrice = new Text[5];
        readonly Image[] cardBg = new Image[5];
        readonly RectTransform[][] blocks = new RectTransform[4][];
        float shakeAt = -9; int shakeCard = -1;
        static readonly Color GOLD = new Color(1, .8f, .24f), INK = new Color(.12f, .13f, .18f), CARD = new Color(1, 1, 1, .94f), DIM = new Color(.55f, .57f, .63f);
        static bool Touchy => Application.isMobilePlatform && !Device.IsTV;          // a TV has a remote, not a touchscreen
        static string OK => Touchy ? "Touch and hold" : Device.IsTV ? "Hold OK" : "Hold Space";
        static string Press => Touchy ? "Tap" : Device.IsTV ? "Press OK" : "Press Space";

        public void Init(Game g)
        {
            G = g;
            font = Resources.Load<Font>("Fonts/Baloo2") ?? Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            round = RoundSprite(64, 22); dot = RoundSprite(64, 32);
            var cg = new GameObject("HUD"); var canvas = cg.AddComponent<Canvas>(); canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var sc = cg.AddComponent<CanvasScaler>(); sc.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; sc.referenceResolution = new Vector2(1920, 1080); sc.matchWidthOrHeight = .5f;
            root = (RectTransform)cg.transform;

            // ---- while driving ----
            runHud = Box(root, "Run", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, null);
            var coin = Img(runHud, dot, GOLD, new Vector2(0, 1), new Vector2(84, -78), new Vector2(64, 64));
            Img(coin, dot, new Color(1, .93f, .55f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(38, 38));
            coins = Label(runHud, "0", 76, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(370, -78), new Vector2(460, 100), Color.white);
            parts = Label(runHud, "", 38, TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(312, -148), new Vector2(520, 60), GOLD);
            speed = Label(runHud, "", 40, TextAnchor.MiddleRight, new Vector2(1, 1), new Vector2(-150, -60), new Vector2(260, 60), Color.white);
            bar = Img(runHud, round, new Color(0, 0, 0, .35f), new Vector2(.5f, 1), new Vector2(0, -42), new Vector2(820, 22));
            barFill = Img(bar, round, GOLD, new Vector2(0, .5f), Vector2.zero, new Vector2(0, 22)); barFill.pivot = new Vector2(0, .5f); barFill.anchoredPosition = Vector2.zero;
            foreach (var f in G.D.flags) { Img(bar, round, Color.white, new Vector2(f / Road.RoadEnd, .5f), Vector2.zero, new Vector2(6, 34)); }
            barCar = Img(bar, dot, new Color(.95f, .45f, .2f), new Vector2(0, .5f), Vector2.zero, new Vector2(30, 30));
            pop = Label(root, "", 84, TextAnchor.MiddleCenter, new Vector2(.5f, .5f), new Vector2(0, 220), new Vector2(1600, 140), Color.white);
            prompt = Label(root, "", 50, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 110), new Vector2(1600, 90), Color.white);
            power = Img(root, round, new Color(0, 0, 0, .4f), new Vector2(1, .5f), new Vector2(-130, 0), new Vector2(54, 420));
            powerFill = Img(power, round, Color.white, new Vector2(.5f, 0), Vector2.zero, new Vector2(42, 0)); powerFill.pivot = new Vector2(.5f, 0); powerFill.anchoredPosition = new Vector2(0, 6);
            powerFillImg = powerFill.GetComponent<Image>();
            Img(power, round, GOLD, new Vector2(.5f, .86f), Vector2.zero, new Vector2(70, 6)); // the gold line: a perfect launch above it

            // ---- the title ----
            title = Box(root, "Title", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, null);
            Label(title, "Clunker Dash", 150, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -210), new Vector2(1600, 200), Color.white);
            Label(title, "Meadow Hills  ·  made in Unity", 52, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -330), new Vector2(1600, 80), GOLD);
            Label(title, Press + " to play", 50, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 130), new Vector2(1600, 80), Color.white);

            // ---- the end card ----
            end = Img(root, round, CARD, new Vector2(.5f, .5f), new Vector2(0, -40), new Vector2(820, 520));
            endTitle = Label(end, "", 78, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -70), new Vector2(780, 100), INK, false);
            endDist = Label(end, "", 64, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -170), new Vector2(780, 90), INK, false);
            endCoins = Label(end, "", 64, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -250), new Vector2(780, 90), new Color(.85f, .55f, .05f), false);
            endBest = Label(end, "", 40, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -325), new Vector2(780, 60), DIM, false);
            endExtra = Label(end, "", 38, TextAnchor.MiddleCenter, new Vector2(.5f, 1), new Vector2(0, -385), new Vector2(780, 60), new Color(.8f, .5f, .05f), false);
            endPrompt = Label(end, "", 42, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 55), new Vector2(780, 60), INK, false);

            // ---- the garage ----
            garage = Box(root, "Garage", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero, null);
            var gc = Img(garage, dot, GOLD, new Vector2(.5f, 1), new Vector2(-170, -80), new Vector2(64, 64));
            Img(gc, dot, new Color(1, .93f, .55f), new Vector2(.5f, .5f), Vector2.zero, new Vector2(38, 38));
            garageCoins = Label(garage, "", 80, TextAnchor.MiddleLeft, new Vector2(.5f, 1), new Vector2(100, -80), new Vector2(460, 110), Color.white);
            garageHint = Label(garage, "", 40, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 520), new Vector2(1700, 60), Color.white);
            string[] names = { "Launcher", "Car", "Coins", "Glider", "Drive!" };
            // four cards 300 wide and the Drive button, centered: 4 x 300 + 3 x 30 + 40 + 240 = 1570
            for (int i = 0; i < 5; i++)
            {
                bool drive = i == 4; float w = drive ? 240 : 300, left = -785 + i * 330 + (drive ? 10 : 0);
                cards[i] = Img(garage, round, CARD, new Vector2(.5f, 0), new Vector2(left + w / 2, 260), new Vector2(w, drive ? 200 : 400));
                cardBg[i] = cards[i].GetComponent<Image>();
                cardName[i] = Label(cards[i], names[i], drive ? 60 : 52, TextAnchor.MiddleCenter, new Vector2(.5f, drive ? .5f : 1), drive ? Vector2.zero : new Vector2(0, -50), new Vector2(w, 80), INK, false);
                if (drive) continue;
                cardLevel[i] = Label(cards[i], "", 31, TextAnchor.UpperCenter, new Vector2(.5f, 1), new Vector2(0, -135), new Vector2(w - 36, 80), DIM, false);
                cardLevel[i].horizontalOverflow = HorizontalWrapMode.Wrap; cardLevel[i].lineSpacing = .85f;
                int n = Econ.Max(G.SHOP[i]); blocks[i] = new RectTransform[n]; float bw = (w - 50) / n;
                for (int b = 0; b < n; b++) blocks[i][b] = Img(cards[i], round, DIM, new Vector2(0, .5f), new Vector2(25 + bw * (b + .5f), -10), new Vector2(bw - 6, 34));
                cardPrice[i] = Label(cards[i], "", 44, TextAnchor.MiddleCenter, new Vector2(.5f, 0), new Vector2(0, 60), new Vector2(w, 70), INK, false);
            }
            Show(G.mode);
        }

        public void Show(Mode m)
        {
            if (root == null) return;
            title.gameObject.SetActive(m == Mode.Title);
            runHud.gameObject.SetActive(m == Mode.Ready || m == Mode.Pull || m == Mode.Run || m == Mode.Stop || m == Mode.End);
            end.gameObject.SetActive(m == Mode.End);
            garage.gameObject.SetActive(m == Mode.Garage);
            power.gameObject.SetActive(m == Mode.Pull);
            if (m == Mode.End) FillEnd();
            if (m == Mode.Garage) FillGarage();
        }

        string Feet(float m) => Mathf.RoundToInt(Mathf.Max(0, m) * 3.28084f).ToString("N0") + " ft";

        void FillEnd()
        {
            var S = G.S;
            endTitle.text = S.finished ? "Road complete!" : S.perfect ? "Great launch!" : "Nice run!";
            endDist.text = Feet(G.lastDist);
            endCoins.text = "+" + G.lastCoins.ToString("N0") + " coins";
            endBest.text = G.lastBest ? "New best!" : "Best " + Feet(G.save.best);
            int found = G.save.PartsFound, of = G.D.glider.parts;
            endExtra.text = S.earned ? "You built the " + G.D.glider.full + "! " + G.D.glider.hint : S.gotPart ? G.D.glider.name + " part " + found + " of " + of + " found!" : found > 0 && found < of ? G.D.glider.name + " parts: " + found + " of " + of + ". Keep looking!" : "";
            endPrompt.text = Press + " for the garage";
        }

        void FillGarage()
        {
            var s = G.save;
            garageCoins.text = s.coins.ToString("N0");
            for (int i = 0; i < 4; i++)
            {
                var kind = G.SHOP[i]; int lv = s.Level(kind), max = Econ.Max(kind), p = Econ.Price(G.D, s, kind);
                bool locked = kind == "glider" && s.glider == 0;
                for (int b = 0; b < blocks[i].Length; b++) blocks[i][b].GetComponent<Image>().color = b < lv ? GOLD : new Color(.85f, .86f, .9f);
                cardLevel[i].text = locked ? "Find its " + G.D.glider.parts + " parts on the road" : kind == "car" ? G.D.stageNames[Mathf.Min(lv, 10)] : "Level " + lv + " of " + max;
                cardPrice[i].text = locked ? s.PartsFound + " / " + G.D.glider.parts + " found" : p < 0 ? "★ Maxed out ★" : p.ToString("N0") + " coins";
                cardPrice[i].color = !locked && p >= 0 && p > s.coins ? DIM : INK;
            }
            garageHint.text = s.glider == 0 && s.PartsFound == 0 ? "Glider parts float beside the road. Drive through them!" : "";
        }

        public int GarageHit(Vector2 screen)
        {
            for (int i = 0; i < 5; i++) if (RectTransformUtility.RectangleContainsScreenPoint(cards[i], screen, null)) return i;
            return -1;
        }
        public void Shake(int i) { shakeCard = i; shakeAt = Time.time; }

        /// <summary>Every frame: the numbers, the pop, the meter, the prompt, and the garage's focus.</summary>
        public void Tick(float d, float u)
        {
            var S = G.S; var m = G.mode;
            coins.text = (m == Mode.End ? (int)G.lastCoins : S.coins + (m == Mode.Run || m == Mode.Stop ? Mathf.RoundToInt(Mathf.Max(0, S.d) * G.st.income) : 0)).ToString("N0");
            int found = G.save.PartsFound;
            parts.text = G.save.glider == 0 ? "Glider parts " + found + "/" + G.D.glider.parts : "";
            speed.text = m == Mode.Run || m == Mode.Stop ? Mathf.RoundToInt(S.v * 2.23694f) + " mph" : "";
            float k = Mathf.Clamp01(d / Road.RoadEnd);
            barFill.sizeDelta = new Vector2(820 * k, 22); barCar.anchorMin = barCar.anchorMax = new Vector2(k, .5f);
            // the pop: grows in, holds, fades
            float t = Time.time - G.toastAt;
            pop.text = t < 1.5f ? G.toast : ""; pop.color = G.toastGold ? GOLD : Color.white;
            pop.transform.localScale = Vector3.one * (t < .12f ? .7f + t * 2.5f : 1);
            var c = pop.color; c.a = t < 1.1f ? 1 : Mathf.Clamp01((1.5f - t) / .4f); pop.color = c;
            prompt.text = m == Mode.Ready ? OK + " to pull back" : m == Mode.Pull ? "Let go to launch!" : m == Mode.Run && S.gliding && !Touchy ? "Down folds the wings" : "";
            if (m == Mode.Pull) { powerFill.sizeDelta = new Vector2(42, (420 - 12) * S.power); powerFillImg.color = S.power >= .86f ? GOLD : Color.white; }
            if (m == Mode.Garage)
            {
                FillGarage();
                for (int i = 0; i < 5; i++)
                {
                    bool on = i == G.garageAt; float pulse = on ? 1.04f + .02f * Mathf.Sin(Time.time * 6) : 1;
                    cards[i].localScale = Vector3.one * pulse;
                    cardBg[i].color = on ? (i == 4 ? GOLD : new Color(1, .97f, .86f)) : CARD;
                    float sh = i == shakeCard ? Mathf.Sin((Time.time - shakeAt) * 50) * 14 * Mathf.Clamp01(1 - (Time.time - shakeAt) * 3) : 0;
                    cards[i].localRotation = Quaternion.Euler(0, 0, sh * .2f);
                }
            }
        }

        // ---------- building blocks ----------
        static Sprite RoundSprite(int size, int radius)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[size * size];
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++)
            {
                float cx = Mathf.Clamp(x + .5f, radius, size - radius), cy = Mathf.Clamp(y + .5f, radius, size - radius);
                float dd = Vector2.Distance(new Vector2(x + .5f, y + .5f), new Vector2(cx, cy));
                byte a = (byte)(255 * Mathf.Clamp01(radius - dd + .5f));
                px[y * size + x] = new Color32(255, 255, 255, a);
            }
            tex.SetPixels32(px); tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(.5f, .5f), 100, 0, SpriteMeshType.FullRect, new Vector4(radius, radius, radius, radius));
        }
        static RectTransform Box(Transform parent, string name, Vector2 aMin, Vector2 aMax, Vector2 pos, Vector2 size, Sprite s)
        {
            var go = new GameObject(name, typeof(RectTransform)); var rt = (RectTransform)go.transform; rt.SetParent(parent, false);
            rt.anchorMin = aMin; rt.anchorMax = aMax; rt.anchoredPosition = pos; rt.sizeDelta = size;
            return rt;
        }
        RectTransform Img(Transform parent, Sprite s, Color c, Vector2 anchor, Vector2 pos, Vector2 size)
        {
            var rt = Box(parent, "Image", anchor, anchor, pos, size, s);
            var im = rt.gameObject.AddComponent<Image>(); im.sprite = s; im.type = Image.Type.Sliced; im.color = c; im.raycastTarget = false;
            return rt;
        }
        Text Label(Transform parent, string text, int size, TextAnchor align, Vector2 anchor, Vector2 pos, Vector2 box, Color c, bool shadow = true)
        {
            var rt = Box(parent, "Text", anchor, anchor, pos, box, null);
            var t = rt.gameObject.AddComponent<Text>(); t.font = font; t.fontSize = size; t.alignment = align; t.color = c; t.text = text; t.raycastTarget = false;
            t.horizontalOverflow = HorizontalWrapMode.Overflow; t.verticalOverflow = VerticalWrapMode.Overflow;
            if (shadow) { var sh = rt.gameObject.AddComponent<Shadow>(); sh.effectColor = new Color(0, 0, 0, .55f); sh.effectDistance = new Vector2(3, -4); }
            return t;
        }
    }
}

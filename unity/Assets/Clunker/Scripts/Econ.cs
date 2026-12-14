// Meadow Hills' share of economy.js: what the Launcher, Car, Coins and Glider levels do, and the save.
// Prices come from the web game itself (meadow.bytes); the numbers below are economy.js's for road 0.
using System;
using UnityEngine;

namespace Clunker
{
    [Serializable]
    public class Save
    {
        public int coins, runs, launcher, car, income, glider, parts; // parts: one bit a glider part found
        public float best;
        const string KEY = "clunker-unity-save";
        public static Save Load() { try { var s = PlayerPrefs.GetString(KEY, ""); if (s != "") return JsonUtility.FromJson<Save>(s); } catch { } return new Save(); }
        public void Store() { PlayerPrefs.SetString(KEY, JsonUtility.ToJson(this)); PlayerPrefs.Save(); }
        public int Level(string kind) => kind == "launcher" ? launcher : kind == "car" ? car : kind == "income" ? income : glider;
        public void AddLevel(string kind) { if (kind == "launcher") launcher++; else if (kind == "car") car++; else if (kind == "income") income++; else glider++; }
        public bool HasPart(int i) => (parts & (1 << i)) != 0;
        public int PartsFound { get { int n = 0; for (int m = parts; m != 0; m >>= 1) n += m & 1; return n; } }
    }

    public class Glide { public float time, sink, drag; }
    public class Stats { public float launch, top, roll, drag, climb, income; public Glide glide; }

    public static class Econ
    {
        public const int MAX_LAUNCHER = 8, MAX_CAR = 10, MAX_INCOME = 5, MAX_GLIDER = 5;
        const float SPEED = 1.1f, ROLL = 1.15f, DRAG = .0002f, LENGTH = 1000, CAR_STEP = .11f;
        static readonly float[] SINK = { 1.5f, 1.3f, 1.1f, .95f, .8f };

        public static int Max(string kind) => kind == "launcher" ? MAX_LAUNCHER : kind == "car" ? MAX_CAR : kind == "income" ? MAX_INCOME : MAX_GLIDER;

        public static Stats Of(Save s)
        {
            int L = Mathf.Min(s.launcher, MAX_LAUNCHER), C = Mathf.Min(s.car, MAX_CAR), I = Mathf.Min(s.income, MAX_INCOME), G = Mathf.Min(s.glider, MAX_GLIDER);
            float launch = (16 + .75f * L) * Mathf.Pow(1 + CAR_STEP, C) * SPEED;
            var st = new Stats { launch = launch, top = launch * .8f, roll = ROLL, drag = DRAG, climb = .92f - .015f * C, income = 1 + .15f * I };
            if (G > 0) st.glide = new Glide { time = Mathf.Min(2.6f + .6f * (G - 1), (.06f + .015f * G) * LENGTH / launch), sink = SINK[G - 1], drag = ROLL * (.8f - .05f * (G - 1)) };
            return st;
        }

        /// <summary>Coins for the next level of kind, or -1 when it's maxed (or, for the glider, not earned yet).</summary>
        public static int Price(MeadowData d, Save s, string kind)
        {
            int[] p = kind == "launcher" ? d.prices.launcher : kind == "car" ? d.prices.car : kind == "income" ? d.prices.income : d.prices.glider;
            int lv = s.Level(kind);
            return lv < 0 || lv >= p.Length ? -1 : p[lv];
        }
    }
}

// The road's shape, read from the tables the web game exported, with the same helpers game.js has
// (curveX, roadY, surf, slopeAt, groundAt, baseY). All in the web game's numbers; World() turns them into Unity's.
using UnityEngine;

namespace Clunker
{
    public static class Road
    {
        static MeadowData D;
        public static float RW, EDGE, OFF;
        public static void Use(MeadowData d) { D = d; RW = d.RW; EDGE = d.EDGE; OFF = d.OFF; }

        static float Tab(float[] t, float d)
        {
            float f = (d - D.tabD0) / D.tabStep;
            if (f <= 0) return t[0];
            int i = (int)f; if (i >= t.Length - 1) return t[t.Length - 1];
            float k = f - i; return t[i] * (1 - k) + t[i + 1] * k;
        }
        /// <summary>x of the road's middle (the web game's sign).</summary>
        public static float CurveX(float d) => Tab(D.curve, d);
        public static float RoadY(float d) => Tab(D.height, d);
        public static float CurveDX(float d) => CurveX(d + .5f) - CurveX(d - .5f);
        public static float CurveDDX(float d) => (CurveX(d + 2) - 2 * CurveX(d) + CurveX(d - 2)) / 4;
        public static float SlopeAt(float d) => RoadY(d + .5f) - RoadY(d - .5f);
        public static float RoadEnd => D.flags[D.flags.Length - 1];

        /// <summary>The road as drawn: straight between rows 5 m apart (game.js surf).</summary>
        public static float SurfCurve(float d) { float a = Mathf.Floor(d / 5) * 5, t = (d - a) / 5; return CurveX(a) * (1 - t) + CurveX(a + 5) * t; }
        public static float SurfY(float d) { float a = Mathf.Floor(d / 5) * 5, t = (d - a) / 5; return RoadY(a) * (1 - t) + RoadY(a + 5) * t; }

        static float Grid(int row, int col)
        {
            row = Mathf.Clamp(row, 0, D.gridRows - 1);
            return D.grid[row * D.gridCols.Length + col];
        }
        /// <summary>The ground as drawn (game.js groundAt): u is the scenery's side (+ = the web game's +x).</summary>
        public static float GroundAt(float u, float d)
        {
            var C = D.gridCols; int j = 0;
            while (j < C.Length - 2 && u > C[j + 1]) j++;
            float u0 = C[j], u1 = C[j + 1], tu = Mathf.Clamp01((u - u0) / (u1 - u0));
            float a = Mathf.Floor(d / 5) * 5, td = (d - a) / 5;
            int row = Mathf.RoundToInt((a - D.gridD0) / D.gridStep);
            float g00 = Grid(row, j), g10 = Grid(row, j + 1), g01 = Grid(row + 1, j), g11 = Grid(row + 1, j + 1);
            return (g00 * (1 - tu) + g10 * tu) * (1 - td) + (g01 * (1 - tu) + g11 * tu) * td;
        }
        /// <summary>Where the car's wheels rest at (u, d), u the car's side: the road, or the grass beside it.</summary>
        public static float BaseY(float u, float d) => Mathf.Abs(u) > RW ? GroundAt(-u, d) + .02f : SurfY(d) + .02f;

        /// <summary>A place on the road (the car's side u: + is right) in Unity's world.</summary>
        public static Vector3 World(float d, float u, float y) => new Vector3(-(SurfCurve(d) - u), y, d);
        /// <summary>The web game's x, y, z in Unity's world: x is mirrored.</summary>
        public static Vector3 W(float x, float y, float z) => new Vector3(-x, y, z);
    }
}

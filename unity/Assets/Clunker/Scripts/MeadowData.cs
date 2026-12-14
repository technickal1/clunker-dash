// Meadow Hills, as exported from the web game by unity/tools/export-meadow.mjs (Resources/meadow.bytes).
// The road's numbers (its bends and hills, the ground beside it, the things on it, prices) and every mesh come from
// the web game's own code, so this Unity version drives and looks like the same road. Only the drawing is Unity's.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Clunker
{
    [Serializable] public class RampSize { public float hw, hl, h; }
    [Serializable] public class Thing { public string kind; public float d, u, hw, hl, h; public int i, id; }
    [Serializable] public class Scenery { public string kind; public float u, d, r; [NonSerialized] public int hitRun = -1; }
    [Serializable] public class Kind { public string name, hit, say; public float slow; }
    [Serializable] public class Prices { public int[] launcher, car, income, glider; }
    [Serializable] public class Extra { public string name, full, hint; public int parts; public string[] partNames; }
    [Serializable] public class CarFacts { public float r, w, len; public float[] wheelAt, mast; }

    /// <summary>The road and everything on it. Distances (d) and sides (u) are the web game's: u is + to the right
    /// of the road's middle for the car and things, and + toward the web game's +x for scenery.</summary>
    [Serializable]
    public class MeadowData
    {
        public string road, name, rampsWith, carName;
        public float[] flags, bonus;
        public float RW, EDGE, OFF, CH, PEG;
        public RampSize ramp;
        public float tabD0, tabStep; public float[] curve, height;
        public float[] gridCols; public float gridD0, gridStep; public int gridRows; public float[] grid;
        public Thing[] things;
        public Scenery[] scenery;
        public Kind[] kinds;
        public float[] lightDir, sun, skyLight, groundLight, sky, fog;
        public Prices prices;
        public Extra glider;
        public string[] stageNames;
        public CarFacts[] cars;
        public int firstPiece, lastPiece;

        [NonSerialized] public Dictionary<string, Mesh> meshes = new Dictionary<string, Mesh>();
        [NonSerialized] public Dictionary<string, bool> unlit = new Dictionary<string, bool>();
        [NonSerialized] public Texture2D palette;

        public Kind KindOf(string n) { foreach (var k in kinds) if (k.name == n) return k; return null; }

        /// <summary>Reads Resources/meadow.bytes: the numbers, the colors and every mesh.</summary>
        public static MeadowData Load()
        {
            var asset = Resources.Load<TextAsset>("meadow");
            if (asset == null) throw new Exception("Resources/meadow.bytes is missing: run node unity/tools/export-meadow.mjs");
            using var r = new BinaryReader(new MemoryStream(asset.bytes));
            var magic = Encoding.ASCII.GetString(r.ReadBytes(4));
            if (magic != "CDM2") throw new Exception("meadow.bytes is an old format (" + magic + "): export it again");
            var data = JsonUtility.FromJson<MeadowData>(Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32())));
            data.meshes = new Dictionary<string, Mesh>(); data.unlit = new Dictionary<string, bool>();

            // The colors: one texel each in a small texture, read with point filtering, so every triangle keeps its
            // exact color while using Unity's standard Lit material (real lights, shadows and fog).
            int nc = r.ReadInt32(), side = 1; while (side * side < nc) side *= 2;
            var tex = new Texture2D(side, side, TextureFormat.RGBA32, false, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, name = "Meadow colors" };
            var px = new Color32[side * side];
            for (int i = 0; i < nc; i++) { var b = r.ReadBytes(3); px[i] = new Color32(b[0], b[1], b[2], 255); }
            tex.SetPixels32(px); tex.Apply(false, true);
            data.palette = tex;

            int nm = r.ReadInt32();
            for (int m = 0; m < nm; m++)
            {
                var name = Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32()));
                int flags = r.ReadInt32(), n = r.ReadInt32();
                bool unlitMesh = (flags & 1) != 0;
                var v = new Vector3[n * 3]; var nr = new Vector3[n * 3]; var uv = new Vector2[n * 3]; var idx = new int[n * 3];
                for (int t = 0; t < n; t++)
                {
                    for (int c = 0; c < 3; c++) v[t * 3 + c] = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                    var normal = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                    int ci = r.ReadUInt16(); bool flat = r.ReadByte() != 0;
                    // A 'flat' triangle was unlit in the web game (decals on the road, grass blades, flowers): here it
                    // takes the light of the ground it lies on, so it sits in the same light as everything else.
                    if (flat && !unlitMesh) normal = Vector3.up;
                    var p = new Vector2((ci % side + .5f) / side, (ci / side + .5f) / side);
                    for (int c = 0; c < 3; c++) { nr[t * 3 + c] = normal; uv[t * 3 + c] = p; idx[t * 3 + c] = t * 3 + c; }
                }
                var mesh = new Mesh { name = name };
                if (v.Length > 65000) mesh.indexFormat = IndexFormat.UInt32;
                mesh.vertices = v; mesh.normals = nr; mesh.uv = uv; mesh.triangles = idx;
                mesh.RecalculateBounds();
                mesh.UploadMeshData(true);
                data.meshes[name] = mesh; data.unlit[name] = unlitMesh;
            }
            return data;
        }
    }
}

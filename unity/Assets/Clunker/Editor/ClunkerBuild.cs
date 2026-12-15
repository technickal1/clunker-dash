// Sets the project up and builds it, from the menu (Clunker > ...) or the command line:
//   Unity -batchmode -quit -projectPath unity -executeMethod Clunker.ClunkerBuild.BuildWeb
// Setup makes the materials (Unity's own URP Lit and Unlit, the far hills and dust shaders, the sky), the scene (empty:
// the game builds everything itself) and the web build's settings. It is safe to run again.
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace Clunker
{
    public static class ClunkerBuild
    {
        const string MAT = "Assets/Clunker/Resources/Materials", SCENE = "Assets/Clunker/Meadow.unity";

        static Material Mat(string name, string shader, Action<Material> set = null)
        {
            var sh = Shader.Find(shader) ?? throw new Exception("No shader called " + shader + " (is the URP package in the project?)");
            var path = MAT + "/" + name + ".mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) { m = new Material(sh); AssetDatabase.CreateAsset(m, path); }
            m.shader = sh; set?.Invoke(m); EditorUtility.SetDirty(m);
            return m;
        }

        [MenuItem("Clunker/Set up project")]
        public static void Setup()
        {
            Directory.CreateDirectory(MAT);
            AssetDatabase.Refresh();
            // the road, scenery and car: URP Lit, matte like painted toys, colors from the palette texture
            Mat("ClunkerLit", "Universal Render Pipeline/Lit", m => { m.SetFloat("_Smoothness", .18f); m.SetFloat("_Metallic", 0); m.SetFloat("_EnvironmentReflections", 0); m.EnableKeyword("_ENVIRONMENTREFLECTIONS_OFF"); m.enableInstancing = true; });
            Mat("ClunkerUnlit", "Universal Render Pipeline/Unlit", m => { m.SetFloat("_Cull", 0); });
            Mat("ClunkerBackdrop", "Clunker/Backdrop");
            Mat("ClunkerPuff", "Clunker/Puff");
            Mat("ClunkerSky", "Skybox/Procedural", m =>
            {
                m.SetFloat("_SunSize", .035f); m.SetFloat("_SunSizeConvergence", 6); m.SetFloat("_AtmosphereThickness", .75f);
                m.SetColor("_SkyTint", new Color(.42f, .62f, .95f)); m.SetColor("_GroundColor", new Color(.55f, .62f, .5f)); m.SetFloat("_Exposure", 1.25f);
            });
            AssetDatabase.SaveAssets();

            // the scene: empty, the game builds itself (Game.Boot)
            if (!File.Exists(SCENE))
            {
                var sc = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                EditorSceneManager.SaveScene(sc, SCENE);
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(SCENE, true) };

            PlayerSettings.companyName = "Clunker Dash"; PlayerSettings.productName = "Clunker Dash (Unity test)";
            // the web build: Brotli, unpacked in the browser (GitHub Pages can't send Content-Encoding), smaller code
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, ManagedStrippingLevel.Medium);
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.runInBackground = false;
            PlayerSettings.defaultWebScreenWidth = 1280; PlayerSettings.defaultWebScreenHeight = 720;
            AssetDatabase.SaveAssets();
            Debug.Log("Clunker: project set up");
        }

        [MenuItem("Clunker/Build for the web")]
        public static void BuildWeb() => Build(BuildTarget.WebGL, "Builds/Web");

        [MenuItem("Clunker/Build for Android TV")]
        public static void BuildAndroid()
        {
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "app.clunkerdash.unitytest");
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.androidTVCompatibility = true;
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARMv7; // the Chromecast with Google TV runs 32-bit apps only (armeabi-v7a); 64-bit would double the build time
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
            SetTvBanner("Assets/Clunker/TV/banner.png");
            Build(BuildTarget.Android, "Builds/Android/ClunkerDashUnity.apk");
        }

        // the Android TV home screen's tile (320x180); without it the tile is blank
        static void SetTvBanner(string path)
        {
            var imp = (TextureImporter)AssetImporter.GetAtPath(path) ?? throw new Exception("No TV banner at " + path);
            imp.textureType = TextureImporterType.Default; imp.npotScale = TextureImporterNPOTScale.None; imp.mipmapEnabled = false;
            imp.alphaIsTransparency = false; imp.textureCompression = TextureImporterCompression.Uncompressed; imp.SaveAndReimport();
            var ps = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]);
            var banners = ps.FindProperty("m_AndroidBanners");
            if (banners.arraySize == 0) banners.InsertArrayElementAtIndex(0);
            var b = banners.GetArrayElementAtIndex(0);
            b.FindPropertyRelative("width").intValue = 320; b.FindPropertyRelative("height").intValue = 180;
            b.FindPropertyRelative("banner").objectReferenceValue = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            ps.ApplyModifiedPropertiesWithoutUndo();
        }

        static void Build(BuildTarget target, string output)
        {
            Setup();
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { SCENE }, locationPathName = output, target = target, options = BuildOptions.None });
            var s = report.summary;
            // the web page: our own, filling the window, instead of Unity's sample page with its footer
            if (target == BuildTarget.WebGL && s.result == BuildResult.Succeeded) File.Copy("tools/web-index.html", Path.Combine(output, "index.html"), true);
            Debug.Log($"Clunker: {target} build {s.result}, {s.totalSize / 1e6:0.0} MB, {s.totalErrors} errors, {s.totalTime.TotalSeconds:0} s -> {output}");
            if (Application.isBatchMode && s.result != BuildResult.Succeeded) EditorApplication.Exit(1);
        }
    }
}

// Is this a TV? On Android TV (the Chromecast) the player has a remote, not a touchscreen, so the hints name its buttons.
using UnityEngine;

namespace Clunker
{
    public static class Device
    {
        static int tv = -1;

        public static bool IsTV { get { if (tv < 0) tv = Check() ? 1 : 0; return tv == 1; } }

        static bool Check()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer");
                using var activity = player.GetStatic<AndroidJavaObject>("currentActivity");
                using var pm = activity.Call<AndroidJavaObject>("getPackageManager");
                return pm.Call<bool>("hasSystemFeature", "android.software.leanback");
            }
            catch (System.Exception e) { Debug.LogWarning("Clunker: could not tell if this is a TV: " + e.Message); return false; }
#else
            return false;
#endif
        }
    }
}

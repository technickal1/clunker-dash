// What the player presses, the same keys as the web game: Space or Enter (OK) to pull back and let go, Left and Right
// to steer, Down to fold the glider's wings. Also a gamepad, the Android TV remote, a mouse, and touch (hold anywhere
// to pull back, slide a finger left or right to steer).
using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace Clunker
{
    public class Controls
    {
        public bool okDown, okUp, okHeld, left, right, up, down, back; // presses this frame (left/right/up/down: menus)
        public float steer;                                            // -1 .. 1, held
        public bool pointerDown; public Vector2 pointer;               // a click or tap this frame, where
        bool wasOk; float touchX0; bool touching;

        public void Read()
        {
            bool ok = false, press = false, release = false, l = false, r = false, u = false, dn = false, bk = false; float s = 0;
            pointerDown = false;
#if ENABLE_INPUT_SYSTEM
            var k = Keyboard.current;
            if (k != null)
            {
                ok |= k.spaceKey.isPressed || k.enterKey.isPressed || k.numpadEnterKey.isPressed;
                press |= k.spaceKey.wasPressedThisFrame || k.enterKey.wasPressedThisFrame || k.numpadEnterKey.wasPressedThisFrame;
                release |= k.spaceKey.wasReleasedThisFrame || k.enterKey.wasReleasedThisFrame || k.numpadEnterKey.wasReleasedThisFrame;
                l = k.leftArrowKey.wasPressedThisFrame || k.aKey.wasPressedThisFrame; r = k.rightArrowKey.wasPressedThisFrame || k.dKey.wasPressedThisFrame;
                u = k.upArrowKey.wasPressedThisFrame || k.wKey.wasPressedThisFrame; dn = k.downArrowKey.wasPressedThisFrame || k.sKey.wasPressedThisFrame;
                bk = k.escapeKey.wasPressedThisFrame || k.backspaceKey.wasPressedThisFrame;
                s += (k.rightArrowKey.isPressed || k.dKey.isPressed ? 1 : 0) - (k.leftArrowKey.isPressed || k.aKey.isPressed ? 1 : 0);
            }
            var g = Gamepad.current;
            if (g != null)
            {
                ok |= g.buttonSouth.isPressed; press |= g.buttonSouth.wasPressedThisFrame; release |= g.buttonSouth.wasReleasedThisFrame;
                l |= g.dpad.left.wasPressedThisFrame; r |= g.dpad.right.wasPressedThisFrame; u |= g.dpad.up.wasPressedThisFrame; dn |= g.dpad.down.wasPressedThisFrame;
                bk |= g.buttonEast.wasPressedThisFrame;
                float gs = g.dpad.x.ReadValue() + g.leftStick.x.ReadValue();
                if (Mathf.Abs(gs) > .2f) s += gs;
            }
            var m = Mouse.current;
            if (m != null && m.leftButton.wasPressedThisFrame) { pointerDown = true; pointer = m.position.ReadValue(); }
            if (m != null) { ok |= m.leftButton.isPressed; press |= m.leftButton.wasPressedThisFrame; release |= m.leftButton.wasReleasedThisFrame; }
            var t = Touchscreen.current;
            if (t != null && t.primaryTouch.press.isPressed)
            {
                var p = t.primaryTouch.position.ReadValue();
                if (!touching) { touching = true; touchX0 = p.x; pointerDown = true; pointer = p; press = true; }
                ok = true;
                s += Mathf.Clamp((p.x - touchX0) / (Screen.width * .12f), -1, 1); // slide a finger to steer
            }
            else { if (touching) release = true; touching = false; }
#else
            ok |= Input.GetKey(KeyCode.Space) || Input.GetKey(KeyCode.Return) || Input.GetKey(KeyCode.JoystickButton0) || Input.GetMouseButton(0);
            l = Input.GetKeyDown(KeyCode.LeftArrow); r = Input.GetKeyDown(KeyCode.RightArrow); u = Input.GetKeyDown(KeyCode.UpArrow); dn = Input.GetKeyDown(KeyCode.DownArrow);
            bk = Input.GetKeyDown(KeyCode.Escape);
            s += (Input.GetKey(KeyCode.RightArrow) ? 1 : 0) - (Input.GetKey(KeyCode.LeftArrow) ? 1 : 0);
            if (Input.GetMouseButtonDown(0)) { pointerDown = true; pointer = Input.mousePosition; }
#endif
#if UNITY_ANDROID && ENABLE_INPUT_SYSTEM && ENABLE_LEGACY_INPUT_MANAGER
            // The Android TV remote. Unity's older input reports its OK (DPAD_CENTER) as JoystickButton0 and its Back as
            // Escape, which the Input System may miss, so read both (the project's input handling is "Both" for this)
            ok |= Input.GetKey(KeyCode.JoystickButton0) || Input.GetKey(KeyCode.Return) || Input.GetKey(KeyCode.KeypadEnter);
            press |= Input.GetKeyDown(KeyCode.JoystickButton0) || Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter);
            release |= Input.GetKeyUp(KeyCode.JoystickButton0) || Input.GetKeyUp(KeyCode.Return) || Input.GetKeyUp(KeyCode.KeypadEnter);
            l |= Input.GetKeyDown(KeyCode.LeftArrow); r |= Input.GetKeyDown(KeyCode.RightArrow); u |= Input.GetKeyDown(KeyCode.UpArrow); dn |= Input.GetKeyDown(KeyCode.DownArrow);
            bk |= Input.GetKeyDown(KeyCode.Escape);
            s += (Input.GetKey(KeyCode.RightArrow) ? 1 : 0) - (Input.GetKey(KeyCode.LeftArrow) ? 1 : 0); // (clamped below, so a key seen twice counts once)
#endif
            // A press or release counts even when both happen inside one frame (a quick tap), and one button letting go
            // counts even while another is still held (so a stuck mouse never blocks Space).
            okDown = press || ok && !wasOk; okUp = release || !ok && wasOk; okHeld = ok; wasOk = ok;
            left = l; right = r; up = u; down = dn; back = bk;
            steer = Mathf.Clamp(s, -1, 1);
        }
    }
}

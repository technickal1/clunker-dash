// The car's state: game.js newCar() and BODY0, field for field, so Game.Step() can follow game.js step() line by line.
namespace Clunker
{
    public enum Mode { Title, Ready, Pull, Run, Stop, End, Garage }

    public class Car
    {
        public float d, u, v, vu, drift, spin, pull, power, pullT; public bool perfect;
        public int flag, coins; public float topSpeed, runT, finishT, slowT, scrape; public bool finished; public float bonkD = -99; public int damage; public float shake;
        public float springD = -1.9f; // where the launcher's plate is
        public bool air; public float y, vy; public bool gliding, glided; public float glideT; public Thing ramp; public float airT; public int jumps; public bool gotPart, earned;
        public float launchV, pushT, ringT = -1, ringA, vn;
        // the body on its springs (display only): heave, pitch, roll and their rates; heading; a crash's knock; steer; nose in the air
        public float bh, bhv, bp, bpv, br, brv, hd, hk, hkv, ws, ap, apv, gp;
    }

    /// <summary>Where the car was one step ago, to draw it between steps.</summary>
    public struct Prev
    {
        public float d, u, y, spin, bh, bp, br, hd, hk, ws, ap, springD, ringT, runT; public bool air;
        public static Prev Of(Car S) => new Prev { d = S.d, u = S.u, y = S.y, air = S.air, spin = S.spin, bh = S.bh, bp = S.bp, br = S.br, hd = S.hd, hk = S.hk, ws = S.ws, ap = S.ap, springD = S.springD, ringT = S.ringT, runT = S.runT };
    }
}

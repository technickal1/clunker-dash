package app.rusttorocket.tv;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.pm.PackageManager;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.util.HashMap;
import java.util.Map;

/**
 * Asks the TV to check in with each connected Bluetooth LE remote every 15 ms while the game is on
 * screen, so two people pressing at once don't wait on each other. Costs the remotes some battery,
 * so it is undone when the game leaves the screen. Without the Bluetooth permission (install.sh
 * grants it) the remotes still work, at their usual speed.
 */
final class RemoteLinks implements InputManager.InputDeviceListener {
    private static final String TAG = "RustToRocketLinks";

    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable speedUp = this::speedUp;
    private final Map<String, BluetoothGatt> links = new HashMap<>();

    RemoteLinks(Activity activity) {
        this.activity = activity;
    }

    void start() {
        if (Build.VERSION.SDK_INT >= 31 && activity.checkSelfPermission(
                Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            Log.i(TAG, "No Bluetooth permission; leaving the remotes as they are");
            return;
        }
        activity.getSystemService(InputManager.class).registerInputDeviceListener(this, main);
        speedUp();
    }

    void stop() {
        activity.getSystemService(InputManager.class).unregisterInputDeviceListener(this);
        main.removeCallbacks(speedUp);
        for (BluetoothGatt link : links.values()) {
            link.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_BALANCED);
            link.close();
        }
        links.clear();
    }

    private void speedUp() {
        BluetoothManager bluetooth = activity.getSystemService(BluetoothManager.class);
        if (bluetooth == null) return;
        for (BluetoothDevice remote : bluetooth.getConnectedDevices(BluetoothProfile.GATT)) {
            String address = remote.getAddress();
            if (links.containsKey(address) || remote.getBondState() != BluetoothDevice.BOND_BONDED) continue;
            BluetoothGatt link = remote.connectGatt(
                    activity, false, new Callback(), BluetoothDevice.TRANSPORT_LE);
            if (link != null) links.put(address, link);
        }
    }

    private final class Callback extends BluetoothGattCallback {
        @Override
        public void onConnectionStateChange(BluetoothGatt link, int status, int state) {
            if (state == BluetoothProfile.STATE_CONNECTED) {
                boolean asked = link.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH);
                Log.i(TAG, "Asked " + link.getDevice().getName() + " for a fast link: " + asked);
            } else if (state == BluetoothProfile.STATE_DISCONNECTED) {
                // The remote went to sleep; onInputDeviceAdded picks it up when it wakes.
                main.post(() -> {
                    if (links.remove(link.getDevice().getAddress(), link)) link.close();
                });
            }
        }
    }

    @Override
    public void onInputDeviceAdded(int deviceId) {
        main.removeCallbacks(speedUp);
        main.postDelayed(speedUp, 1500); // let the remote finish connecting first
    }

    @Override
    public void onInputDeviceRemoved(int deviceId) {}

    @Override
    public void onInputDeviceChanged(int deviceId) {}
}

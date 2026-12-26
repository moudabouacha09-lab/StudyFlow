package space.manus.study.gatekeeper

import android.app.admin.DeviceAdminReceiver

/**
 * Optional Device Admin receiver strictly for extra uninstall friction.
 * Declares ZERO wipe/lock/password policies and is NEVER enabled automatically.
 */
class GatekeeperDeviceAdminReceiver : DeviceAdminReceiver()

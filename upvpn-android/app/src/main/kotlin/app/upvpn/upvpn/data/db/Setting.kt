package app.upvpn.upvpn.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * A setting of the app, one row for each. A setting that has no row has its default, so a
 * new setting needs no migration: see [app.upvpn.upvpn.data.SettingsRepository].
 *
 * None of the settings is a secret.
 */
@Entity(tableName = "setting")
data class Setting(
    @PrimaryKey(autoGenerate = false)
    val name: String,
    val value: String
)

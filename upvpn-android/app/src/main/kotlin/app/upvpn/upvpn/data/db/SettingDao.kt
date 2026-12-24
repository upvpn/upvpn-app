package app.upvpn.upvpn.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface SettingDao {

    @Query("SELECT value FROM setting WHERE name = :name")
    suspend fun get(name: String): String?

    @Query("SELECT value FROM setting WHERE name = :name")
    fun observe(name: String): Flow<String?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun set(setting: Setting)
}

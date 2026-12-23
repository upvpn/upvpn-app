package app.upvpn.upvpn.ui.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.upvpn.upvpn.data.SettingsRepository
import app.upvpn.upvpn.model.EndpointIpVersion
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class SettingsViewModel(
    private val settingsRepository: SettingsRepository,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO
) : ViewModel() {

    val endpointIpVersion = settingsRepository.endpointIpVersionFlow()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), EndpointIpVersion.DEFAULT)

    fun setEndpointIpVersion(endpointIpVersion: EndpointIpVersion) {
        viewModelScope.launch(dispatcher) {
            settingsRepository.setEndpointIpVersion(endpointIpVersion)
        }
    }
}

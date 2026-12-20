package com.opticrowd.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.opticrowd.mobile.data.LocaleCode
import com.opticrowd.mobile.data.TextScaleMode
import com.opticrowd.mobile.data.ThemePreference
import com.opticrowd.mobile.ui.screens.LiveAwsApp
import com.opticrowd.mobile.ui.theme.OptiCrowdTheme

/**
 * Production release entry point.
 * Connects directly to AWS API Gateway (opticrowd-dev / ap-southeast-2) and Amazon Cognito.
 * A venue QR can also connect to the organizer computer over private Wi-Fi.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            var themePreference by remember { mutableStateOf(ThemePreference.NIGHT) }
            var lowPower by remember { mutableStateOf(false) }
            var reducedMotion by remember { mutableStateOf(false) }

            OptiCrowdTheme(
                themePreference = themePreference,
                lowPowerPreference = lowPower,
                reducedMotionSetting = reducedMotion,
                locale = LocaleCode.EN,
                textScale = TextScaleMode.DEFAULT,
            ) {
                LiveAwsApp(
                    reducedMotion = reducedMotion,
                    lowPower = lowPower,
                    onReducedMotionChange = { reducedMotion = it },
                    onLowPowerChange = { lowPower = it },
                    onToggleTheme = {
                        themePreference = if (themePreference == ThemePreference.NIGHT) {
                            ThemePreference.DAY
                        } else {
                            ThemePreference.NIGHT
                        }
                    },
                )
            }
        }
    }
}

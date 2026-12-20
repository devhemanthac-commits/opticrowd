package com.opticrowd.mobile.ui.theme

import android.provider.Settings
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.opticrowd.mobile.R
import com.opticrowd.mobile.data.LocaleCode
import com.opticrowd.mobile.data.TextScaleMode
import com.opticrowd.mobile.data.ThemePreference

@Immutable
data class OptiCrowdColors(
    val isDark: Boolean,
    val bg: Color,
    val bgSubtle: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val surfaceMuted: Color,
    val surfaceHero: Color,
    val border: Color,
    val borderStrong: Color,
    val text: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val textInverse: Color,
    val primary: Color,
    val primaryHover: Color,
    val primarySoft: Color,
    val primaryInk: Color,
    val primaryGlow: Color,
    val accent: Color,
    val accentSoft: Color,
    val accentInk: Color,
    val ctaBg: Color,
    val ctaText: Color,
    val success: Color,
    val successSoft: Color,
    val successInk: Color,
    val caution: Color,
    val cautionSoft: Color,
    val cautionInk: Color,
    val error: Color,
    val errorSoft: Color,
    val errorInk: Color,
    val infoSoft: Color,
    val infoInk: Color,
    val navBg: Color,
    val topBarBg: Color,
    val backdrop: Color,
    val brandGradientColors: List<Color>,
    val orbGradientColors: List<Color>,
) {
    val brandBrush: Brush get() = Brush.linearGradient(brandGradientColors)
    val orbBrush: Brush get() = Brush.linearGradient(orbGradientColors)
}

val DaylightColors = OptiCrowdColors(
    isDark = false,
    bg = Color(0xFFFAF6F2),
    bgSubtle = Color(0xFFF2EBE4),
    surface = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFFFFFFF),
    surfaceMuted = Color(0xFFF3ECE6),
    surfaceHero = Color(0xFF1A1014),
    border = Color(0xFFE8DDD4),
    borderStrong = Color(0xFFCEBEB2),
    text = Color(0xFF1D1412),
    textSecondary = Color(0xFF53443F),
    textMuted = Color(0xFF695751),
    textInverse = Color(0xFFFFFFFF),
    primary = Color(0xFFD93B25),
    primaryHover = Color(0xFFBA2F1B),
    primarySoft = Color(0xFFFCEAE6),
    primaryInk = Color(0xFFA82816),
    primaryGlow = Color(0x4DE0432D),
    accent = Color(0xFFC77E06),
    accentSoft = Color(0xFFFEF2DB),
    accentInk = Color(0xFF845100),
    ctaBg = Color(0xFF1D1412),
    ctaText = Color(0xFFFFFFFF),
    success = Color(0xFF147D61),
    successSoft = Color(0xFFE3F5EE),
    successInk = Color(0xFF0C5C47),
    caution = Color(0xFFB46304),
    cautionSoft = Color(0xFFFEF3DF),
    cautionInk = Color(0xFF7F4400),
    error = Color(0xFFBE253D),
    errorSoft = Color(0xFFFDEBEF),
    errorInk = Color(0xFF8F182B),
    infoSoft = Color(0xFFF5ECE6),
    infoInk = Color(0xFF5A3A28),
    navBg = Color(0xE0FFFCF9),
    topBarBg = Color(0xDCFAF6F2),
    backdrop = Color(0x8F100B11),
    brandGradientColors = listOf(Color(0xFFE0432D), Color(0xFFF07A28), Color(0xFFE8B11C)),
    orbGradientColors = listOf(Color(0xFFE0432D), Color(0xFFF07A28), Color(0xFFF0B429)),
)

val NightColors = OptiCrowdColors(
    isDark = true,
    bg = Color(0xFF100B11),
    bgSubtle = Color(0xFF160F18),
    surface = Color(0xFF1B131D),
    surfaceElevated = Color(0xFF231926),
    surfaceMuted = Color(0xFF261C29),
    surfaceHero = Color(0xFF140D16),
    border = Color(0x1CFFFFFF),
    borderStrong = Color(0x33FFFFFF),
    text = Color(0xFFFCF6F2),
    textSecondary = Color(0xFFC8BAC0),
    textMuted = Color(0xFFA6959C),
    textInverse = Color(0xFF100B11),
    primary = Color(0xFFFF6B52),
    primaryHover = Color(0xFFFF826D),
    primarySoft = Color(0x2EFF6B52),
    primaryInk = Color(0xFFFFB2A3),
    primaryGlow = Color(0x6BFF6B52),
    accent = Color(0xFFFBBF49),
    accentSoft = Color(0x29FBBF49),
    accentInk = Color(0xFFFFD985),
    ctaBg = Color(0xFFFCF6F2),
    ctaText = Color(0xFF100B11),
    success = Color(0xFF3CDCA8),
    successSoft = Color(0x243CDCA8),
    successInk = Color(0xFF7EF0CA),
    caution = Color(0xFFFBBF49),
    cautionSoft = Color(0x26FBBF49),
    cautionInk = Color(0xFFFDD887),
    error = Color(0xFFFF6A7D),
    errorSoft = Color(0x29FF6A7D),
    errorInk = Color(0xFFFFA6B2),
    infoSoft = Color(0x24FF9E7A),
    infoInk = Color(0xFFFFC4AC),
    navBg = Color(0xE0160F18),
    topBarBg = Color(0xD6100B11),
    backdrop = Color(0xC7040206),
    brandGradientColors = listOf(Color(0xFFFF5A3D), Color(0xFFFF8A3D), Color(0xFFFBBF49)),
    orbGradientColors = listOf(Color(0xFFFF5238), Color(0xFFFF8A3D), Color(0xFFFBBF49)),
)

val OledNightColors = NightColors.copy(
    bg = Color(0xFF070408),
    surface = Color(0xFF100A12),
    surfaceElevated = Color(0xFF160E18),
    border = Color(0x14FFECE0),
)

val SafeStandbyBlue = Color(0xFF09132B)

@OptIn(ExperimentalTextApi::class)
val SpaceGroteskFamily = FontFamily(
    Font(
        R.font.space_grotesk_medium,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(500)),
    ),
    Font(
        R.font.space_grotesk_medium,
        weight = FontWeight.SemiBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(600)),
    ),
    Font(
        R.font.space_grotesk_medium,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(700)),
    ),
)

@OptIn(ExperimentalTextApi::class)
val InterFamily = FontFamily(
    Font(
        R.font.inter_regular,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(400)),
    ),
    Font(
        R.font.inter_regular,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(500)),
    ),
    Font(
        R.font.inter_regular,
        weight = FontWeight.SemiBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(600)),
    ),
    Font(
        R.font.inter_regular,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(700)),
    ),
)

val EyebrowStyle = TextStyle(
    fontFamily = SpaceGroteskFamily,
    fontWeight = FontWeight.Bold,
    fontSize = 11.sp,
    letterSpacing = 1.32.sp,
    lineHeight = 14.sp,
)

private val OptiCrowdTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 42.sp,
        letterSpacing = (-1.05).sp,
        lineHeight = 46.sp,
    ),
    headlineLarge = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        letterSpacing = (-0.65).sp,
        lineHeight = 31.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        letterSpacing = (-0.55).sp,
        lineHeight = 27.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 19.sp,
        letterSpacing = (-0.45).sp,
        lineHeight = 24.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 16.sp,
        letterSpacing = (-0.3).sp,
        lineHeight = 21.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 14.sp,
        lineHeight = 19.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 13.5.sp,
        lineHeight = 19.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 17.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 14.sp,
        lineHeight = 18.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = InterFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = SpaceGroteskFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 11.sp,
        letterSpacing = 0.2.sp,
        lineHeight = 14.sp,
    ),
)

object OptiCrowdRadius {
    val Sm = 10.dp
    val Md = 18.dp
    val Lg = 24.dp
    val Xl = 28.dp
    val Pill = 999.dp
}

private val OptiCrowdShapes = Shapes(
    small = RoundedCornerShape(OptiCrowdRadius.Sm),
    medium = RoundedCornerShape(OptiCrowdRadius.Md),
    large = RoundedCornerShape(OptiCrowdRadius.Lg),
    extraLarge = RoundedCornerShape(OptiCrowdRadius.Xl),
)

val LocalOptiCrowdColors = staticCompositionLocalOf { DaylightColors }
val LocalReducedMotion = staticCompositionLocalOf { false }
val LocalLocaleCode = staticCompositionLocalOf { LocaleCode.EN }

@Composable
fun OptiCrowdTheme(
    themePreference: ThemePreference = ThemePreference.NIGHT,
    lowPowerPreference: Boolean = false,
    reducedMotionSetting: Boolean = false,
    locale: LocaleCode = LocaleCode.EN,
    textScale: TextScaleMode = TextScaleMode.DEFAULT,
    content: @Composable () -> Unit,
) {
    val isDark = when (themePreference) {
        ThemePreference.AUTO -> isSystemInDarkTheme()
        ThemePreference.DAY -> false
        ThemePreference.NIGHT -> true
    }

    val colors = when {
        isDark && lowPowerPreference -> OledNightColors
        isDark -> NightColors
        else -> DaylightColors
    }

    val context = LocalContext.current
    val osReducedMotion = try {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    } catch (_: Exception) {
        false
    }
    val effectiveReducedMotion = reducedMotionSetting || osReducedMotion

    val m3Scheme = if (isDark) {
        darkColorScheme(
            primary = colors.primary,
            onPrimary = Color.White,
            primaryContainer = colors.primarySoft,
            onPrimaryContainer = colors.primaryInk,
            secondary = colors.accent,
            onSecondary = colors.textInverse,
            background = colors.bg,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            surfaceVariant = colors.surfaceMuted,
            onSurfaceVariant = colors.textSecondary,
            outline = colors.border,
            error = colors.error,
            onError = Color.White,
        )
    } else {
        lightColorScheme(
            primary = colors.primary,
            onPrimary = Color.White,
            primaryContainer = colors.primarySoft,
            onPrimaryContainer = colors.primaryInk,
            secondary = colors.accent,
            onSecondary = Color.White,
            background = colors.bg,
            onBackground = colors.text,
            surface = colors.surface,
            onSurface = colors.text,
            surfaceVariant = colors.surfaceMuted,
            onSurfaceVariant = colors.textSecondary,
            outline = colors.border,
            error = colors.error,
            onError = Color.White,
        )
    }

    val baseDensity = LocalDensity.current
    val scaledDensity = Density(
        density = baseDensity.density,
        fontScale = baseDensity.fontScale * textScale.multiplier,
    )
    val layoutDirection = if (locale == LocaleCode.AR) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalOptiCrowdColors provides colors,
        LocalReducedMotion provides effectiveReducedMotion,
        LocalLocaleCode provides locale,
        LocalDensity provides scaledDensity,
        LocalLayoutDirection provides layoutDirection,
    ) {
        MaterialTheme(
            colorScheme = m3Scheme,
            typography = OptiCrowdTypography,
            shapes = OptiCrowdShapes,
            content = content,
        )
    }
}

object OptiCrowdThemeTokens {
    val colors: OptiCrowdColors
        @Composable get() = LocalOptiCrowdColors.current
    val reducedMotion: Boolean
        @Composable get() = LocalReducedMotion.current
    val locale: LocaleCode
        @Composable get() = LocalLocaleCode.current
}

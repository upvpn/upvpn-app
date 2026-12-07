//
//  WelcomeScreenView.swift
//  UpVPN
//
//  Created by Himanshu on 7/26/24.
//

import SwiftUI

struct WelcomeView: View {
    var showSpinnner = true
    var body: some View {
        VStack(spacing: 15) {
            GlowingLogo()
            if showSpinnner {
                ProgressView()
            }
        }
        .frame(minWidth: 325, maxWidth: .infinity)
    }
}

/// The logo over a soft neutral glow, matching the black and white icon: a white glow in
/// dark appearance, a gray halo and drop shadow in light appearance.
/// The glow is drawn outside of the logo's frame and takes no space in layout.
struct GlowingLogo: View {
    var size: CGFloat = 100

    @Environment(\.colorScheme) private var colorScheme

    private var isDark: Bool { colorScheme == .dark }

    private var glow: Color { isDark ? .white : .black }

    var body: some View {
        Image("upvpn")
            .resizable()
            .aspectRatio(contentMode: .fit)
            .frame(width: size, height: size)
            // hairline around the black tile, keeps its edge visible in dark mode
            .background(
                Image("upvpn")
                    .renderingMode(.template)
                    .resizable()
                    .foregroundColor(.white.opacity(0.12))
                    .padding(-1)
            )
            .shadow(color: glow.opacity(isDark ? 0.1 : 0.2), radius: size * 0.08, y: isDark ? 0 : size * 0.05)
            .background(
                RadialGradient(
                    stops: [
                        .init(color: glow.opacity(isDark ? 0.12 : 0.07), location: 0.5),
                        .init(color: glow.opacity(0), location: 1),
                    ],
                    center: .center,
                    startRadius: 0,
                    endRadius: size * 0.72
                )
                .frame(width: size * 1.44, height: size * 1.44)
            )
    }
}

#Preview {
    WelcomeView()
}

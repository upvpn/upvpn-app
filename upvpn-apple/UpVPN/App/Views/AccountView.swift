//
//  AccountView.swift
//  UpVPN
//
//  Created by Himanshu on 8/16/24.
//

import SwiftUI

struct AccountView: View {
    @EnvironmentObject var authViewModel: AuthViewModel

    var body: some View {
        if let email = authViewModel.signedInUserEmail {
            VStack(spacing: 12) {
                // the image is a black rounded square, black fills the rest of the circle
                Image("upvpn")
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: Self.logoSize, height: Self.logoSize)
                    .background(Color.black)
                    .clipShape(Circle())
                    // keeps the black circle visible on dark background
                    .overlay(Circle().strokeBorder(Color.primary.opacity(0.25), lineWidth: 2))
                    .accessibilityHidden(true)

                emailText(email)
            }
            .frame(maxWidth: .infinity)
        } else {
            Text("Unauthenticated")
        }
    }

    private func emailText(_ email: String) -> some View {
        let text = Text(email)
            .font(.body)
            .foregroundColor(.secondary)
            .lineLimit(1)
            .truncationMode(.middle)
        #if os(tvOS)
        return text
        #else
        return text.textSelection(.enabled)
        #endif
    }

    private static var logoSize: CGFloat {
        #if os(macOS)
        return 64
        #elseif os(tvOS)
        return 120
        #else
        return 80
        #endif
    }
}

#Preview {
    AccountView()
        .environmentObject(AuthViewModel(dataRepository: DataRepository.shared, isDisconnected: { return false }))
}

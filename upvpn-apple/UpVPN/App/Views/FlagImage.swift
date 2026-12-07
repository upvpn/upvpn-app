//
//  FlagImage.swift
//  UpVPN
//
//  Created by Himanshu on 7/29/24.
//

import SwiftUI
import FlagKit

struct FlagImage: View {
    var countryCode: String

    var body: some View {
        // no flag for a country code FlagKit does not know
        if let flag = Flag(countryCode: countryCode) {
            #if os(iOS)
            Image(uiImage: flag.image(style: .roundedRect))
            #elseif os(tvOS)
            Image(uiImage: flag.image(style: .roundedRect))
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(minWidth: 50, maxWidth: 50)
            #elseif os(macOS)
            Image(nsImage: flag.originalImage)
                .clipShape(RoundedRectangle(cornerRadius: 3))
            #endif
        } else {
            Image(systemName: "globe")
        }
    }
}

#Preview {
    FlagImage(countryCode: "US")
}

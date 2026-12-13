import React from "react";
import { View, Text, Pressable, Image } from "react-native";
import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react-native";

const APP_ICON = require("../../assets/icon.png");

type Props = {
  children: React.ReactNode;
};

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Beklenmeyen bir sorun oluştu.",
    };
  }

  componentDidCatch(error: Error) {
    console.error("[ErrorBoundary] Yakalanan hata:", error);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View className="flex-1 bg-zinc-950 items-center justify-center px-6">
          <View className="w-full max-w-sm rounded-3xl border border-pink-500/30 bg-zinc-900/95 p-6 items-center">
            <View className="relative mb-4">
              <View className="h-16 w-16 rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950">
                <Image
                  source={APP_ICON}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="cover"
                />
              </View>
              <View className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-full bg-rose-500 border-2 border-zinc-900 items-center justify-center">
                <AlertTriangle size={14} color="#ffffff" />
              </View>
            </View>

            <Text className="text-lg font-black text-white text-center">
              Küçük Bir Pürüz Oluştu
            </Text>
            <Text className="text-xs text-zinc-400 text-center mt-2 leading-5">
              Endişelenme, verilerin güvende. Aşağıdaki butona dokunarak kaldığın yerden devam
              edebilirsin.
            </Text>

            <View className="mt-4 w-full flex-row items-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-950/25 px-3.5 py-2.5">
              <ShieldAlert size={15} color="#fb7185" />
              <Text className="text-[11px] text-rose-200/90 flex-1" numberOfLines={3}>
                {this.state.message}
              </Text>
            </View>

            <Pressable
              onPress={this.handleReset}
              className="mt-5 w-full h-12 flex-row items-center justify-center gap-2 rounded-2xl bg-[#FF007F] active:opacity-90"
            >
              <RefreshCw size={16} color="#ffffff" />
              <Text className="text-sm font-black text-white">Uygulamayı Yenile</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

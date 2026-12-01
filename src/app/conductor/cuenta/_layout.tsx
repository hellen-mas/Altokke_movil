import { Stack } from "expo-router";

export const unstable_settings = { initialRouteName: "index" };

export default function CuentaConductorLayout() {
    return(
        <Stack
            screenOptions={{
                headerShown: false,
            }}
        ></Stack>
    )
}

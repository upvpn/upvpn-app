fn main() -> Result<(), Box<dyn std::error::Error>> {
    const PROTO_PATH: &str = "proto/upvpn-controller.proto";
    tonic_prost_build::configure().compile_protos(&[PROTO_PATH], &["proto"])?;
    println!("cargo:rerun-if-changed=proto");
    Ok(())
}
